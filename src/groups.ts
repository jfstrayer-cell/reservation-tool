// Group requests for the private room at 552 Duluth.
// Rules come from the "Guide des demandes de groupes 552" (Oct. 2026) and JF's 2026 decisions:
// 8 to 35 guests (JF, 17 Dec. 2026), only the questions needed for a first contact, no payment and no
// prices on the public form: the team follows up with the guest, then confirms the booking.
// Drinks (BYOB or wine service) are settled in that follow-up, not on the form.

import pg from "pg";
import { DateTime } from "luxon";
import { enqueueJobs, JobKind } from "./jobs.js";

export const GROUP_LIMITS = { minGuests: 8, maxGuests: 35, idealMin: 25, idealMax: 30, farAheadMonths: 3 };

export const OPTIONS = {
  gateau: "Gâteau apporté",
  musiciens: "Musiciens en direct (cachet des artistes)",
  musique_perso: "Musique du groupe (liste de lecture, DJ)",
  decoration: "Décoration par le groupe",
  ecran: "Écran ou karaoké",
  verres: "Verres de dégustation",
  plan_de_table: "Plan de table particulier",
} as const;
export type OptionKey = keyof typeof OPTIONS;

export const CONTACT_PREFS = { courriel: "Courriel", sms: "Texto (SMS)", telephone: "Appel téléphonique" } as const;
export type ContactPref = keyof typeof CONTACT_PREFS;
export const CALL_TIMES = { matin: "Matin", midi: "Midi", apres_midi: "Après-midi", soir: "Soir" } as const;
export type CallTime = keyof typeof CALL_TIMES;

export interface GroupRequestInput {
  eventDate: string;          // YYYY-MM-DD
  alternateDate?: string;     // YYYY-MM-DD
  arrivalTime?: string;       // HH:mm
  guestsMin: number;
  guestsMax?: number;
  occasion?: string;
  eventFormat: "souper" | "cocktail" | "traiteur" | "concert" | "autre";
  drinks?: "apportez" | "service" | "a_discuter"; // staff only, optional
  options?: string[];
  dietaryNotes?: string;
  message?: string;
  contactName: string;
  organisation?: string;
  email: string;
  phone?: string;
  language?: "fr" | "en";
  contactPrefs: ContactPref[];
  callTime?: CallTime;
  consent: boolean;           // request handled and kept in the client file (required)
  promoEmail?: boolean;
  promoSms?: boolean;
}

export interface ValidationResult {
  ok: boolean;
  errors: Record<string, string>;
  notices: string[];          // shown to the guest, not blocking
  value?: Required<Pick<GroupRequestInput, "eventDate" | "guestsMin" | "eventFormat" | "contactName" | "email" | "consent" | "promoEmail" | "promoSms">> &
    Omit<GroupRequestInput, "guestsMax"> & { guestsMax: number; options: OptionKey[] };
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const cleanLong = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function validateGroupRequest(raw: Record<string, unknown>, opts: { today: string; zone: string; staff?: boolean }): ValidationResult {
  const errors: Record<string, string> = {};
  const notices: string[] = [];
  // Guest-facing messages follow the form's language (the staff screen is French).
  const en = !opts.staff && raw.language === "en";
  const t = (fr: string, english: string) => (en ? english : fr);

  const eventDate = clean(raw.eventDate, 10);
  const d = DateTime.fromISO(eventDate, { zone: opts.zone });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !d.isValid) errors.eventDate = t("Choisissez une date.", "Please choose a date.");
  else if (eventDate < opts.today) errors.eventDate = t("Cette date est déjà passée.", "This date has already passed.");

  const alternateDate = clean(raw.alternateDate, 10);
  if (alternateDate && (!/^\d{4}-\d{2}-\d{2}$/.test(alternateDate) || alternateDate < opts.today)) errors.alternateDate = t("Date de rechange invalide.", "Invalid alternate date.");

  const arrivalTime = clean(raw.arrivalTime, 5);
  if (arrivalTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) errors.arrivalTime = t("Heure invalide.", "Invalid time.");

  const guestsMin = Number(raw.guestsMin);
  const guestsMax = raw.guestsMax === undefined || raw.guestsMax === "" || raw.guestsMax === null ? guestsMin : Number(raw.guestsMax);
  if (!Number.isInteger(guestsMin) || guestsMin < 1) errors.guestsMin = t("Indiquez le nombre de convives.", "Please enter the number of guests.");
  else if (!Number.isInteger(guestsMax) || guestsMax < guestsMin) errors.guestsMax = t("Le maximum doit être égal ou supérieur au minimum.", "The maximum must be equal to or greater than the minimum.");
  else {
    if (guestsMax < GROUP_LIMITS.minGuests)
      notices.push(t(`Notre salle privée reçoit les groupes à partir de ${GROUP_LIMITS.minGuests} personnes. Pour un plus petit groupe, vous pouvez réserver une table directement en ligne. Nous étudierons tout de même votre demande.`, `Our private room welcomes groups of ${GROUP_LIMITS.minGuests} or more. For a smaller group, you can book a table directly online. We will still review your request.`));
    if (guestsMax > GROUP_LIMITS.maxGuests)
      notices.push(t(`Notre salle privée accueille jusqu'à ${GROUP_LIMITS.maxGuests} convives. Nous vous contacterons pour voir les possibilités pour votre groupe.`, `Our private room seats up to ${GROUP_LIMITS.maxGuests} guests. We will contact you to look at the options for your group.`));
  }

  const eventFormat = clean(raw.eventFormat, 20) as GroupRequestInput["eventFormat"];
  // "cocktail" (bouchées) retiré à la demande du chef et "concert" retiré à la demande de JF (déc. 2026) : les musiciens
  // sont une option (cachet des artistes), distincte de la musique de l'organisateur. Gardés dans le type pour les demandes déjà reçues.
  if (!["souper", "traiteur", "autre"].includes(eventFormat)) errors.eventFormat = t("Choisissez le type d'événement.", "Please choose the type of event.");

  const drinksRaw = clean(raw.drinks, 20);
  const drinks = (["apportez", "service", "a_discuter"].includes(drinksRaw) ? drinksRaw : undefined) as GroupRequestInput["drinks"];

  const options = (Array.isArray(raw.options) ? raw.options : []).filter((o): o is OptionKey => typeof o === "string" && o in OPTIONS);

  const contactName = clean(raw.contactName, 120);
  if (!contactName) errors.contactName = t("Votre nom est requis.", "Your name is required.");
  const email = clean(raw.email, 200).toLowerCase();
  const phone = clean(raw.phone, 40);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const phoneOk = phone.replace(/\D/g, "").length >= 10;

  const prefsRaw = Array.isArray(raw.contactPrefs) ? raw.contactPrefs : [];
  const contactPrefs = [...new Set(prefsRaw.filter((p): p is ContactPref => typeof p === "string" && p in CONTACT_PREFS))];
  if (!contactPrefs.length) errors.contactPrefs = t("Choisissez au moins une façon de vous joindre.", "Please choose at least one way to reach you.");
  const callTimeRaw = clean(raw.callTime, 12);
  const callTime = callTimeRaw in CALL_TIMES ? (callTimeRaw as CallTime) : undefined;
  if (contactPrefs.includes("telephone") && !callTime) errors.callTime = t("Indiquez le meilleur moment pour vous appeler.", "Please tell us the best time to call you.");
  const promoEmail = raw.promoEmail === true;
  const promoSms = raw.promoSms === true;
  if ((contactPrefs.includes("sms") || contactPrefs.includes("telephone") || promoSms) && !phoneOk)
    errors.phone = t("Un numéro de téléphone valide est nécessaire pour vous joindre par téléphone ou par texto.", "A valid phone number is needed to reach you by phone or text message.");
  if (opts.staff) {
    // Taken on the phone: a phone number is enough; the offer can be sent once an email is known.
    if (email && !emailOk) errors.email = "Courriel invalide.";
    if (!email && !phone) errors.phone ??= "Un téléphone ou un courriel est nécessaire pour revenir au client.";
    if (raw.consent !== true) errors.consent = "Confirmez que le client accepte d'être recontacté.";
  } else {
    if (!emailOk) errors.email = t("Un courriel valide est requis pour vous envoyer les détails de votre événement.", "A valid email is required to send you the details of your event.");
    if (raw.consent !== true) errors.consent = t("Votre accord est nécessaire pour que nous puissions traiter votre demande.", "Your consent is needed for us to process your request.");
  }

  if (d.isValid && !errors.eventDate) {
    const months = d.diff(DateTime.fromISO(opts.today, { zone: opts.zone }), "months").months;
    if (months > GROUP_LIMITS.farAheadMonths)
      notices.push(t("Votre événement est dans plus de trois mois : nous confirmerons la date maintenant, et le menu sera finalisé quelques mois avant, selon le marché et la saison.", "Your event is more than three months away: we will confirm the date now, and the menu will be finalized a few months before, depending on the market and the season."));
  }

  if (Object.keys(errors).length) return { ok: false, errors, notices };
  return {
    ok: true,
    errors,
    notices,
    value: {
      eventDate,
      alternateDate: alternateDate || undefined,
      arrivalTime: arrivalTime || undefined,
      guestsMin,
      guestsMax,
      occasion: clean(raw.occasion, 120) || undefined,
      eventFormat,
      drinks,
      options,
      contactPrefs,
      callTime: contactPrefs.includes("telephone") ? callTime : undefined,
      dietaryNotes: cleanLong(raw.dietaryNotes, 1000) || undefined,
      message: cleanLong(raw.message, 2000) || undefined,
      contactName,
      organisation: clean(raw.organisation, 160) || undefined,
      email,
      phone: phone || undefined,
      language: raw.language === "en" ? "en" : "fr",
      consent: true,
      promoEmail,
      promoSms,
    },
  };
}

/** Registre ID: AAAA-MM-JJ-XXX (event date + first three letters of the last name, no accents). */
export function registreId(eventDate: string, contactName: string): string {
  const parts = contactName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z ]/g, " ").trim().split(/\s+/);
  const last = (parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? "").toUpperCase();
  return `${eventDate}-${(last + "XXX").slice(0, 3)}`;
}

export async function createGroupRequest(
  pool: pg.Pool, restaurantId: string, v: NonNullable<ValidationResult["value"]>, source = "formulaire web", jobKinds: JobKind[] = [],
) {
  // The request and its follow-up actions are saved together: if this succeeds, nothing can be lost.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string; registre_id: string }>(
      `INSERT INTO group_request (restaurant_id, registre_id, event_date, alternate_date, arrival_time, guests_min, guests_max,
         occasion, event_format, drinks, options, dietary_notes, message, contact_name, organisation, email, phone, language, consent, source,
         contact_prefs, call_time, promo_email, promo_sms, consent_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24, now())
       RETURNING id, registre_id`,
      [restaurantId, registreId(v.eventDate, v.contactName), v.eventDate, v.alternateDate ?? null, v.arrivalTime ?? null, v.guestsMin, v.guestsMax,
        v.occasion ?? null, v.eventFormat, v.drinks ?? null, v.options, v.dietaryNotes ?? null, v.message ?? null, v.contactName, v.organisation ?? null,
        v.email ?? "", v.phone ?? null, v.language ?? "fr", v.consent, source,
        v.contactPrefs, v.callTime ?? null, v.promoEmail, v.promoSms],
    );
    await enqueueJobs(client, rows[0].id, jobKinds);
    await client.query("COMMIT");
    return { id: rows[0].id, registreId: rows[0].registre_id };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export interface GroupRequestRow {
  id: string; registreId: string; status: string; eventDate: string; alternateDate: string | null; arrivalTime: string | null;
  guestsMin: number; guestsMax: number; occasion: string | null; eventFormat: string; drinks: string | null; options: string[];
  dietaryNotes: string | null; message: string | null; contactName: string; organisation: string | null; email: string;
  phone: string | null; language: string; source: string; createdAt: string; handledAt: string | null;
  contactPrefs: string[]; callTime: string | null; promoEmail: boolean; promoSms: boolean;
  driveFolderId?: string | null; cancelledAt?: string | null;
}

const SELECT_ROW = `SELECT id, registre_id, status, to_char(event_date, 'YYYY-MM-DD') AS event_date, to_char(alternate_date, 'YYYY-MM-DD') AS alternate_date,
            to_char(arrival_time, 'HH24:MI') AS arrival_time, guests_min, guests_max, occasion, event_format, drinks, options, dietary_notes,
            message, contact_name, organisation, email, phone, language, source, created_at, handled_at,
            contact_prefs, call_time, promo_email, promo_sms, drive_folder_id, cancelled_at
       FROM group_request`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toRow(r: any): GroupRequestRow {
  return {
    id: r.id, registreId: r.registre_id, status: r.status, eventDate: r.event_date, alternateDate: r.alternate_date, arrivalTime: r.arrival_time,
    guestsMin: r.guests_min, guestsMax: r.guests_max, occasion: r.occasion, eventFormat: r.event_format, drinks: r.drinks, options: r.options,
    dietaryNotes: r.dietary_notes, message: r.message, contactName: r.contact_name, organisation: r.organisation, email: r.email,
    phone: r.phone, language: r.language, source: r.source, createdAt: r.created_at.toISOString(), handledAt: r.handled_at ? r.handled_at.toISOString() : null,
    contactPrefs: r.contact_prefs, callTime: r.call_time, promoEmail: r.promo_email, promoSms: r.promo_sms,
    driveFolderId: r.drive_folder_id ?? null, cancelledAt: r.cancelled_at ? r.cancelled_at.toISOString() : null,
  };
}

export async function getGroupRequest(pool: pg.Pool, id: string): Promise<GroupRequestRow | null> {
  const { rows } = await pool.query(`${SELECT_ROW} WHERE id = $1`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function listGroupRequests(pool: pg.Pool, restaurantId: string): Promise<GroupRequestRow[]> {
  const { rows } = await pool.query(
    `${SELECT_ROW} WHERE restaurant_id = $1 AND status <> 'archivee'
      ORDER BY (status = 'demande') DESC, created_at DESC LIMIT 200`,
    [restaurantId],
  );
  return rows.map(toRow);
}

// Confirmation levels (JF, 23 Dec. 2026): demandé → réservé (date retenue, offre approuvée) → confirmé (frais payés) → annulé.
export const GROUP_STATUSES = ["demande", "reservee", "confirmee", "annulee"] as const;
export type GroupStatus = (typeof GROUP_STATUSES)[number];

/** Changes a request's status. If it has a calendar event, the event is queued to follow the new status. */
export async function markGroupRequest(pool: pg.Pool, restaurantId: string, id: string, status: GroupStatus, by: string) {
  const res = await pool.query(
    `UPDATE group_request SET status = $3, handled_at = CASE WHEN $3 = 'demande' THEN NULL ELSE coalesce(handled_at, now()) END, handled_by = $4,
            cancelled_at = CASE WHEN $3 = 'annulee' THEN coalesce(cancelled_at, now()) ELSE NULL END
      WHERE id = $1 AND restaurant_id = $2`,
    [id, restaurantId, status, by],
  );
  if (res.rowCount === 0) throw new Error("Demande introuvable");
  await pool.query(
    `UPDATE group_request_job SET status = 'pending', attempts = 0, next_run_at = now(), alerted_at = NULL, last_error = NULL, updated_at = now()
      WHERE group_request_id = $1 AND kind = 'calendar_event'`,
    [id],
  );
  // One week after a cancellation, the calendar entry is deleted (the Registre line and the folder are kept).
  // The job checks the status again when it runs, so a request put back in play before then keeps its entry.
  if (status === "annulee")
    await pool.query(
      `INSERT INTO group_request_job (group_request_id, kind, next_run_at)
         SELECT $1, 'calendar_cleanup', now() + interval '7 days'
          WHERE EXISTS (SELECT 1 FROM group_request_job WHERE group_request_id = $1 AND kind = 'calendar_event')
       ON CONFLICT (group_request_id, kind) DO UPDATE SET status = 'pending', attempts = 0, next_run_at = now() + interval '7 days',
             alerted_at = NULL, last_error = NULL, updated_at = now()`,
      [id],
    );
}

export async function setDriveFolder(pool: pg.Pool, id: string, folderId: string) {
  await pool.query("UPDATE group_request SET drive_folder_id = $2 WHERE id = $1", [id, folderId]);
}
