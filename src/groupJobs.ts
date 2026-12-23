// What happens after a group request is saved: the email to the team (with the one-page PDF sheet),
// and later the Drive folder and the calendar event. Run through the queue in jobs.ts.
//
// Settings (Cloud Run environment variables, no secrets):
//   GROUP_JOBS        actions switched on, e.g. "email_notify"         (empty = none)
//   GROUP_NOTIFY_TO   who receives the email, comma-separated          (pilot: jfstrayer@lesoiseaux.ca)
//   GROUP_NOTIFY_CC   copies, comma-separated                          (later: Julian moves here or to TO)
//   MAIL_FROM         Workspace address that sends                     (default: first GROUP_NOTIFY_TO)
//   ALERT_TO          who is alerted after 3 failures                  (default: jfstrayer@lesoiseaux.ca)
//   APP_BASE_URL      public address of the app, for the link to /staff/groupes
//   REGISTRE_SHEET_ID / JOURNAL_DOC_ID   the Registre (Google Sheets) and the Journal (Google Doc), shared with the app
//   CALENDAR_ID       the 552 Google calendar; CALENDAR_AS_USER = Workspace user the app acts as (delegation)
//                     — or, without it, the calendar shared with the app (CALENDAR_EVENT_HOURS, default 4; CALENDAR_DEFAULT_TIME, default 18:00)

import pg from "pg";
import { AlertFn, Job, JobHandler, JobKind, runDueJobs, RunSummary } from "./jobs.js";
import { getGroupRequest, GroupRequestRow, OPTIONS, setDriveFolder } from "./groups.js";
import { buildGroupSheetPdf, contactPrefsLabel, FORMAT_LABELS, frDate, frTime, guestsLabel, promoLabel } from "./groupSheet.js";
import { appToken, googleApi, Mail, SCOPES, sendGmail, workspaceToken } from "./google.js";
import { GoogleCalls, RegistreSettings, writeFolderLinks, writeToRegistre } from "./registre.js";
import { CalendarCalls, CalendarSettings, cleanupCalendarEvent, syncCalendarEvent } from "./calendar.js";
import { DriveCalls, driveCalls, ensureGroupFolder, FolderSettings, folderSettings } from "./groupFolder.js";
import { DateTime } from "luxon";

const list = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export interface NotifySettings {
  to: string[];
  cc: string[];
  from: string;
  alertTo: string;
  baseUrl: string;
  zone: string;
}

export function notifySettings(env: Record<string, string | undefined> = process.env, zone = "America/Toronto"): NotifySettings {
  const to = list(env.GROUP_NOTIFY_TO);
  return {
    to,
    cc: list(env.GROUP_NOTIFY_CC),
    from: env.MAIL_FROM || to[0] || "",
    alertTo: env.ALERT_TO || "jfstrayer@lesoiseaux.ca",
    baseUrl: (env.APP_BASE_URL || "").replace(/\/$/, ""),
    zone,
  };
}

export function notificationSubject(r: GroupRequestRow): string {
  return `${r.language === "en" ? "[EN] " : ""}Nouvelle demande de groupe — ${frDate(r.eventDate)} — ${guestsLabel(r)} convives — ${r.contactName}`;
}

export function notificationBody(r: GroupRequestRow, s: NotifySettings): string {
  const lines = [
    `Nouvelle demande pour la salle privée du 552 (réf. ${r.registreId}).`,
    "",
    `Date : ${frDate(r.eventDate)} à ${frTime(r.arrivalTime)}${r.alternateDate ? ` (rechange : ${frDate(r.alternateDate)})` : ""}`,
    `Convives : ${guestsLabel(r)}`,
    `Formule : ${FORMAT_LABELS[r.eventFormat] ?? r.eventFormat}${r.occasion ? ` — ${r.occasion}` : ""}`,
    ...(r.options.length ? [`Autres besoins : ${r.options.map((o) => (OPTIONS as Record<string, string>)[o] ?? o).join(", ")}`] : []),
    ...(r.options.includes("musiciens") ? ["À prévoir : repas des musiciens."] : []),
    "",
    `Client : ${r.contactName}${r.organisation ? ` (${r.organisation})` : ""}${r.language === "en" ? " — demande faite en ANGLAIS (répondre en anglais)" : ""}`,
    `Courriel : ${r.email || "—"}`,
    `Téléphone : ${r.phone ?? "—"}`,
    `Préfère être joint par : ${contactPrefsLabel(r)}`,
    `Promotions : ${promoLabel(r)}`,
  ];
  if (r.dietaryNotes) lines.push("", `Allergies : ${r.dietaryNotes}`);
  if (r.message) lines.push("", "Message du client :", r.message);
  lines.push("", "La fiche complète est en pièce jointe (PDF, une page, prête à imprimer).");
  if (s.baseUrl) lines.push(`Toutes les demandes : ${s.baseUrl}/staff/groupes`);
  lines.push("", "Aucun courriel n'a été envoyé au client : c'est l'équipe qui le contacte.");
  return lines.join("\n");
}

export async function buildNotification(r: GroupRequestRow, s: NotifySettings): Promise<Mail> {
  const pdf = await buildGroupSheetPdf(r, { receivedAt: r.createdAt, zone: s.zone, staffUrl: s.baseUrl ? `${s.baseUrl}/staff/groupes` : undefined });
  const safeName = r.contactName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 -]/g, "").trim().replace(/\s+/g, " ");
  return {
    from: s.from,
    to: s.to,
    cc: s.cc,
    subject: notificationSubject(r),
    text: notificationBody(r, s),
    attachments: [{ filename: `Fiche groupe ${r.registreId} - ${safeName}.pdf`, contentType: "application/pdf", content: pdf }],
  };
}

export type Sender = (m: Mail) => Promise<string>;

export function registreSettings(env: Record<string, string | undefined> = process.env, zone = "America/Toronto"): RegistreSettings {
  return { sheetId: env.REGISTRE_SHEET_ID ?? "", journalDocId: env.JOURNAL_DOC_ID ?? "", zone };
}

export function calendarSettings(env: Record<string, string | undefined> = process.env, zone = "America/Toronto"): CalendarSettings {
  return {
    calendarId: env.CALENDAR_ID ?? "", zone, baseUrl: (env.APP_BASE_URL || "").replace(/\/$/, ""),
    durationHours: Number(env.CALENDAR_EVENT_HOURS) || 4, defaultTime: env.CALENDAR_DEFAULT_TIME || "18:00",
  };
}

/**
 * Real Calendar calls. With CALENDAR_AS_USER set (e.g. jfstrayer@lesoiseaux.ca), the app acts as that Workspace
 * user through domain-wide delegation (scope calendar.events), because the domain's policy does not let a
 * calendar be shared for editing with an address outside lesoiseaux.ca. Without it, the app uses its own
 * identity (works only if the calendar is shared with it for editing).
 */
export function calendarCalls(env: Record<string, string | undefined> = process.env): CalendarCalls {
  const asUser = env.CALENDAR_AS_USER;
  const token = () => (asUser ? workspaceToken(asUser, [SCOPES.calendarEvents]) : appToken([SCOPES.calendarEvents]));
  const base = (cal: string) => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal)}/events`;
  return {
    async get(cal, id) {
      const res = await fetch(`${base(cal)}/${id}`, { headers: { Authorization: `Bearer ${await token()}` } });
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new Error(`Lecture de l'agenda (partagé avec l'app ?) : HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
      return res.json();
    },
    async insert(cal, event) {
      return googleApi(await token(), base(cal), { method: "POST", body: event }, "Création de l'événement (agenda partagé avec l'app ?)");
    },
    async patch(cal, id, event) {
      return googleApi(await token(), `${base(cal)}/${id}`, { method: "PATCH", body: event }, "Mise à jour de l'événement");
    },
    async remove(cal, id) {
      const res = await fetch(`${base(cal)}/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
      if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Suppression de l'événement : HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    },
  };
}

/** Real Sheets and Docs calls, as the app's own identity (files shared with it). */
export function googleCalls(): GoogleCalls {
  const token = () => appToken([SCOPES.sheets, SCOPES.docs]);
  const sheets = "https://sheets.googleapis.com/v4/spreadsheets";
  return {
    async getValues(sheetId, range) {
      const res = await googleApi(await token(), `${sheets}/${sheetId}/values/${encodeURIComponent(range)}`, {}, "Lecture du Registre");
      return (res.values ?? []) as string[][];
    },
    async appendRow(sheetId, range, row) {
      const res = await googleApi(
        await token(),
        `${sheets}/${sheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        { method: "POST", body: { values: [row] } },
        "Ajout au Registre (partagé avec l'app ?)",
      );
      return res.updates?.updatedRange as string | undefined;
    },
    async docText(docId) {
      const doc = await googleApi(await token(), `https://docs.googleapis.com/v1/documents/${docId}`, {}, "Lecture du Journal (partagé avec l'app ?)");
      const parts: string[] = [];
      for (const el of doc.body?.content ?? [])
        for (const pe of el.paragraph?.elements ?? []) if (pe.textRun?.content) parts.push(pe.textRun.content);
      return parts.join("");
    },
    async updateCells(sheetId, updates) {
      await googleApi(await token(), `${sheets}/${sheetId}/values:batchUpdate`, {
        method: "POST", body: { valueInputOption: "USER_ENTERED", data: updates.map(([range, value]) => ({ range, values: [[value]] })) },
      }, "Mise à jour du Registre");
    },
    async appendToDoc(docId, text) {
      await googleApi(await token(), `https://docs.googleapis.com/v1/documents/${docId}:batchUpdate`,
        { method: "POST", body: { requests: [{ insertText: { endOfSegmentLocation: {}, text } }] } }, "Ajout au Journal");
    },
  };
}

export function groupJobHandlers(
  pool: pg.Pool, s: NotifySettings, send: Sender = sendGmail,
  reg: RegistreSettings = registreSettings(process.env, s.zone), google: () => GoogleCalls = googleCalls,
  cal: CalendarSettings = calendarSettings(process.env, s.zone), calendar: () => CalendarCalls = () => calendarCalls(),
  folder: FolderSettings = folderSettings(process.env, s.zone), drive: () => DriveCalls = () => driveCalls(() => appToken([SCOPES.drive])),
): Partial<Record<JobKind, JobHandler>> {
  return {
    drive_folder: async (job: Job) => {
      const r = await getGroupRequest(pool, job.groupRequestId);
      if (!r) throw new Error("Demande introuvable");
      const today = DateTime.now().setZone(s.zone).toISODate()!;
      const res = await ensureGroupFolder(r, folder, drive(),
        () => buildGroupSheetPdf(r, { receivedAt: r.createdAt, zone: s.zone, staffUrl: s.baseUrl ? `${s.baseUrl}/staff/groupes` : undefined }), today);
      await setDriveFolder(pool, r.id, res.folderId);
      // Links in the Registre (« Dossier du groupe », « Fiche »): best effort, the line may not be written yet.
      let registre = "non configuré";
      if (reg.sheetId) registre = await writeFolderLinks(r, res.folderLink, res.files.fiche ? `https://drive.google.com/file/d/${res.files.fiche}/view` : "", reg, google()).catch((e) => `non fait (${e instanceof Error ? e.message : e})`);
      return { ...res, registre };
    },
    calendar_cleanup: async (job: Job) => {
      const r = await getGroupRequest(pool, job.groupRequestId);
      if (!r) throw new Error("Demande introuvable");
      return cleanupCalendarEvent(r, cal, calendar());
    },
    calendar_event: async (job: Job) => {
      const r = await getGroupRequest(pool, job.groupRequestId);
      if (!r) throw new Error("Demande introuvable");
      return syncCalendarEvent(r, cal, calendar());
    },
    registre: async (job: Job) => {
      const r = await getGroupRequest(pool, job.groupRequestId);
      if (!r) throw new Error("Demande introuvable");
      return writeToRegistre(r, reg, google());
    },
    email_notify: async (job: Job) => {
      if (!s.to.length || !s.from) throw new Error("Destinataire non configuré (GROUP_NOTIFY_TO)");
      const r = await getGroupRequest(pool, job.groupRequestId);
      if (!r) throw new Error("Demande introuvable");
      const id = await send(await buildNotification(r, s));
      return { gmailMessageId: id, to: s.to, cc: s.cc };
    },
  };
}

export function groupJobAlert(pool: pg.Pool, s: NotifySettings, send: Sender = sendGmail): AlertFn {
  return async (job, error) => {
    const r = await getGroupRequest(pool, job.groupRequestId);
    const what: Record<string, string> = { email_notify: "le courriel à l'équipe", registre: "la ligne au Registre des groupes", drive_folder: "le dossier Drive du groupe", calendar_event: "l'événement d'agenda", calendar_cleanup: "la suppression de l'événement d'agenda annulé" };
    await send({
      from: s.from || s.alertTo,
      to: [s.alertTo],
      subject: `ALERTE outil de réservation — ${what[job.kind] ?? job.kind} n'a pas pu être fait (${r?.registreId ?? job.groupRequestId})`,
      text: [
        `Après ${job.attempts} essais, ${what[job.kind] ?? job.kind} n'a pas pu être fait pour la demande ${r?.registreId ?? job.groupRequestId}` +
          (r ? ` (${r.contactName}, ${frDate(r.eventDate)}).` : "."),
        "",
        "La demande elle-même est bien enregistrée : elle est visible dans l'écran des demandes de groupe.",
        s.baseUrl ? `${s.baseUrl}/staff/groupes` : "",
        "",
        `Dernière erreur : ${error}`,
      ].join("\n"),
    });
  };
}

/** Runs the due follow-up actions. Safe to call often; never throws because of a job. */
export async function runGroupJobs(pool: pg.Pool, zone: string, onlyRequest?: string): Promise<RunSummary> {
  const s = notifySettings(process.env, zone);
  return runDueJobs(pool, groupJobHandlers(pool, s), groupJobAlert(pool, s), { onlyRequest });
}
