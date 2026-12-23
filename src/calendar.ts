// Google Calendar: one event per group request, in the 552 calendar, that follows the request's status.
//   demande   → « [EN ATTENTE] … », tentative, yellow (5): temporary entry, to confirm or delete
//   reservee  → « [RÉSERVÉ] … », tentative, orange (6): date held, offer approved, fees not yet paid
//   confirmee → « [CONFIRMÉ] … », green (10): room fees paid
//   annulee   → « [ANNULÉ] … », grey (8), shown as free; deleted one week after the cancellation
// The event id is derived from the request id, so a retry never creates a second event.
// Access: the 552 calendar is shared with the app's service account (« Apporter des modifications aux événements »).
// The app cannot invite Julian and Guillaume personally without Workspace delegation: they see the event
// because they follow the 552 calendar.

import { DateTime } from "luxon";
import type { GroupRequestRow } from "./groups.js";
import { contactPrefsLabel, FORMAT_LABELS, frDate, frTime, guestsLabel } from "./groupSheet.js";

export interface CalendarSettings { calendarId: string; zone: string; baseUrl: string; durationHours: number; defaultTime: string }

export function calendarEventId(requestId: string): string {
  return `grp${requestId.replace(/-/g, "").toLowerCase()}`; // hex is valid base32hex, as Google requires
}

const LOOK: Record<string, { prefix: string; colorId: string; status: string; transparency: string }> = {
  demande: { prefix: "[EN ATTENTE]", colorId: "5", status: "tentative", transparency: "opaque" },
  reservee: { prefix: "[RÉSERVÉ]", colorId: "6", status: "tentative", transparency: "opaque" },
  traitee: { prefix: "[RÉSERVÉ]", colorId: "6", status: "tentative", transparency: "opaque" },
  confirmee: { prefix: "[CONFIRMÉ]", colorId: "10", status: "confirmed", transparency: "opaque" },
  annulee: { prefix: "[ANNULÉ]", colorId: "8", status: "tentative", transparency: "transparent" },
  archivee: { prefix: "[ANNULÉ]", colorId: "8", status: "tentative", transparency: "transparent" },
};

export function calendarEvent(r: GroupRequestRow, s: CalendarSettings) {
  const look = LOOK[r.status] ?? LOOK.demande;
  const start = DateTime.fromISO(`${r.eventDate}T${r.arrivalTime ?? s.defaultTime}`, { zone: s.zone });
  const end = start.plus({ hours: s.durationHours });
  const summary = [`${look.prefix} Groupe de ${guestsLabel(r)}`, r.occasion, r.contactName].filter(Boolean).join(" — ");
  const description = [
    `Réf. ${r.registreId} · statut : ${({ demande: "demandé (à confirmer ou supprimer)", reservee: "réservé (frais de location à payer)", traitee: "réservé", confirmee: "confirmé", annulee: "annulé" } as Record<string, string>)[r.status] ?? r.status}`,
    "",
    `Date : ${frDate(r.eventDate)} à ${frTime(r.arrivalTime)}${r.arrivalTime ? "" : ` (heure non précisée : ${frTime(s.defaultTime)} par défaut)`}`,
    r.alternateDate ? `Date de rechange : ${frDate(r.alternateDate)}` : "",
    `Convives : ${guestsLabel(r)}`,
    `Formule : ${FORMAT_LABELS[r.eventFormat] ?? r.eventFormat}`,
    r.occasion ? `Occasion : ${r.occasion}` : "",
    r.options.length ? `Autres besoins : ${r.options.join(", ")}` : "",
    r.dietaryNotes ? `Allergies : ${r.dietaryNotes}` : "",
    r.message ? `\nMessage du client :\n${r.message}` : "",
    "",
    `Client : ${r.contactName}${r.organisation ? ` (${r.organisation})` : ""}`,
    `Courriel : ${r.email || "—"} · Téléphone : ${r.phone ?? "—"}`,
    `Préfère être joint par : ${contactPrefsLabel(r)}`,
    "",
    s.baseUrl ? `Demande dans l'outil : ${s.baseUrl}/staff/groupes` : "",
  ].filter((l) => l !== "").join("\n").replace(/\n{3,}/g, "\n\n");
  return {
    id: calendarEventId(r.id),
    summary,
    description,
    location: "Les Oiseaux de Passage, salle privée du 552, avenue Duluth Est, Montréal",
    start: { dateTime: start.toISO({ suppressMilliseconds: true }), timeZone: s.zone },
    end: { dateTime: end.toISO({ suppressMilliseconds: true }), timeZone: s.zone },
    colorId: look.colorId,
    status: look.status,
    transparency: look.transparency,
  };
}

export interface CalendarCalls {
  get(calendarId: string, eventId: string): Promise<Record<string, unknown> | null>; // null if not found
  insert(calendarId: string, event: Record<string, unknown>): Promise<Record<string, unknown>>;
  patch(calendarId: string, eventId: string, event: Record<string, unknown>): Promise<Record<string, unknown>>;
  remove(calendarId: string, eventId: string): Promise<void>;
}

/** One week after a cancellation: deletes the entry if the request is still cancelled. */
export async function cleanupCalendarEvent(r: GroupRequestRow, s: CalendarSettings, c: CalendarCalls): Promise<Record<string, unknown>> {
  if (r.status !== "annulee" && r.status !== "archivee") return { action: "rien à faire (la demande n'est plus annulée)" };
  if (!s.calendarId) throw new Error("Agenda non configuré (CALENDAR_ID)");
  const id = calendarEventId(r.id);
  if (!(await c.get(s.calendarId, id))) return { calendarEventId: id, action: "déjà supprimé" };
  await c.remove(s.calendarId, id);
  return { calendarEventId: id, action: "supprimé (annulé depuis 7 jours)" };
}

/** Creates the event, or brings it in line with the request's current status. */
export async function syncCalendarEvent(r: GroupRequestRow, s: CalendarSettings, c: CalendarCalls): Promise<Record<string, unknown>> {
  if (!s.calendarId) throw new Error("Agenda non configuré (CALENDAR_ID)");
  const ev = calendarEvent(r, s);
  const existing = await c.get(s.calendarId, ev.id);
  if (!existing) {
    const created = await c.insert(s.calendarId, ev);
    return { calendarEventId: ev.id, action: "créé", link: created.htmlLink };
  }
  const { id: _id, ...changes } = ev;
  const updated = await c.patch(s.calendarId, ev.id, changes);
  return { calendarEventId: ev.id, action: "mis à jour", summary: ev.summary, link: updated.htmlLink };
}
