// "Registre des groupes 552" (Google Sheets) and "Journal des changements — Groupes 552" (Google Doc).
// For each new group request: one line in the Registre tab (status « Demande »), one line in the Échanges
// tab, and a short entry at the end of the Journal. Each step checks first that it was not already done,
// so a retry after a partial failure never creates a duplicate.
//
// Access: the files are shared with the app's own service account (editor). No Workspace delegation.
// Settings: REGISTRE_SHEET_ID, JOURNAL_DOC_ID (Cloud Run environment variables).

import { DateTime } from "luxon";
import type { GroupRequestRow } from "./groups.js";
import { OPTIONS } from "./groups.js";
import { contactPrefsLabel, FORMAT_LABELS, frDate, frTime, guestsLabel, promoLabel } from "./groupSheet.js";

/** Registre columns A–AD, in the sheet's order (row 1 of the Registre tab). AD « Langue » added 23 Dec. 2026. */
export const REGISTRE_COLUMNS = [
  "ID", "Date", "Moment", "Client / organisme", "Contact", "Courriel", "Téléphone", "Formule", "Menu et prix", "Convives prévus",
  "Statut", "Offre envoyée le", "Offre approuvée le", "200 $ payés le", "J-15", "Relance J-15 créée le", "J-7", "Relance J-7 créée le",
  "Convives confirmés", "Allergies / demandes spéciales", "Fiche", "Notes", "Salle", "Source de la demande", "Options demandées",
  "Prochaine action (à valider par JF)", "Fil Gmail (ID)", "Dernier échange le", "Dossier du groupe", "Langue",
] as const;

const optionLabels = (r: GroupRequestRow) => r.options.map((o) => (OPTIONS as Record<string, string>)[o] ?? o).join(", ");
const sourceLabel = (r: GroupRequestRow) =>
  r.source === "formulaire web" ? "Formulaire web (lesoiseaux.ca/groupes)" : r.source.startsWith("téléphone") ? "Téléphone (pris par le personnel)" : r.source;

export function registreRow(r: GroupRequestRow, zone: string): string[] {
  const event = DateTime.fromISO(r.eventDate, { zone });
  const received = DateTime.fromISO(r.createdAt).setZone(zone);
  const notes = [
    `Demande reçue par ${r.source === "formulaire web" ? "le formulaire web" : "téléphone (personnel)"} le ${received.setLocale("fr-CA").toFormat("d LLLL yyyy 'à' HH 'h' mm")}.`,
    r.occasion ? `Occasion : ${r.occasion}.` : "",
    r.alternateDate ? `Date de rechange : ${frDate(r.alternateDate)}.` : "",
    r.message ? `Message : ${r.message}` : "",
    `Préfère être joint par : ${contactPrefsLabel(r)}. Promotions : ${promoLabel(r).toLowerCase()}.`,
  ].filter(Boolean).join(" ");
  const cells: Record<(typeof REGISTRE_COLUMNS)[number], string> = {
    "ID": r.registreId,
    "Date": event.setLocale("en").toFormat("yyyy-LL-dd ccc"),
    "Moment": r.arrivalTime ? `Soir, arrivée ${frTime(r.arrivalTime)}` : "Soir",
    "Client / organisme": r.organisation ?? r.occasion ?? "",
    "Contact": r.contactName,
    "Courriel": r.email,
    "Téléphone": r.phone ?? "",
    "Formule": FORMAT_LABELS[r.eventFormat] ?? r.eventFormat,
    "Menu et prix": "",
    "Convives prévus": r.guestsMin === r.guestsMax ? `${r.guestsMin}` : `${r.guestsMin}-${r.guestsMax}`,
    "Statut": "Demande",
    "Offre envoyée le": "", "Offre approuvée le": "", "200 $ payés le": "",
    "J-15": event.minus({ days: 15 }).toISODate()!,
    "Relance J-15 créée le": "",
    "J-7": event.minus({ days: 7 }).toISODate()!,
    "Relance J-7 créée le": "", "Convives confirmés": "",
    "Allergies / demandes spéciales": r.dietaryNotes ?? "",
    "Fiche": "",
    "Notes": notes,
    "Salle": "552",
    "Source de la demande": sourceLabel(r),
    "Options demandées": optionLabels(r),
    "Prochaine action (à valider par JF)":
      `Répondre d'ici le ${received.plus({ hours: 48 }).setLocale("fr-CA").toFormat("d LLLL 'à' HH 'h' mm")} (délai de 48 h). Contact préféré : ${contactPrefsLabel(r)}.`,
    "Fil Gmail (ID)": "",
    "Dernier échange le": received.toISODate()!,
    "Dossier du groupe": "",
    // Language of the request (FR, EN, and later any other code), so the team answers in the guest's language.
    "Langue": (r.language || "fr").toUpperCase(),
  };
  return REGISTRE_COLUMNS.map((c) => cells[c]);
}

/** Échanges tab: ID événement, Date, Type, De, À, Objet, Demandes / contenu, Réponse ou suite donnée, Fil, Message. */
export const ECHANGE_SUBJECT = "Demande de groupe (formulaire de l'outil de réservation)";
export function echangeRow(r: GroupRequestRow, zone: string): string[] {
  const received = DateTime.fromISO(r.createdAt).setZone(zone);
  const content = [
    `${frDate(r.eventDate)}, ${frTime(r.arrivalTime)}, ${guestsLabel(r)} convives`,
    FORMAT_LABELS[r.eventFormat] ?? r.eventFormat,
    r.occasion ?? "",
    r.options.length ? `besoins : ${optionLabels(r)}` : "",
    r.dietaryNotes ? `allergies : ${r.dietaryNotes}` : "",
    r.message ? `message : ${r.message}` : "",
  ].filter(Boolean).join(" ; ");
  return [
    r.registreId,
    received.toISODate()!,
    "Reçu",
    `${r.contactName}${r.email ? ` (${r.email})` : ""}`,
    r.source === "formulaire web" ? "Formulaire salle privée (outil de réservation)" : "Personnel (téléphone)",
    ECHANGE_SUBJECT,
    content,
    "À faire : réponse sous 48 h",
    "",
    "",
  ];
}

export function journalEntry(r: GroupRequestRow, zone: string, rowAdded: boolean): string {
  const now = DateTime.now().setZone(zone).setLocale("fr-CA");
  return [
    "",
    `${now.toFormat("yyyy-LL-dd (HH 'h' mm)")} — Outil de réservation (automatique) — [${r.registreId}]`,
    "",
    rowAdded
      ? `Quoi : nouvelle demande de groupe reçue (${r.contactName}, ${frDate(r.eventDate)}, ${guestsLabel(r)} convives) : ligne ${r.registreId} ajoutée au Registre (statut « Demande ») et ligne ajoutée à Échanges.`
      : `Quoi : nouvelle demande reçue pour ${r.registreId}, qui existait déjà au Registre : aucune ligne ajoutée au Registre ; ligne ajoutée à Échanges.`,
    "",
    `Pourquoi : demande envoyée par ${r.source === "formulaire web" ? "le formulaire web lesoiseaux.ca/groupes" : "le personnel (téléphone)"}.`,
    "",
    rowAdded ? "À vérifier : rien d'automatique de plus ; la réponse au client reste à préparer par l'équipe." : `À vérifier : s'agit-il du même groupe ou d'un autre avec la même référence ? Voir les notes de la demande dans /staff/groupes.`,
    "",
  ].join("\n");
}

export interface GoogleCalls {
  getValues(sheetId: string, range: string): Promise<string[][]>;
  appendRow(sheetId: string, range: string, row: string[]): Promise<string | undefined>; // returns the updated range
  updateCells(sheetId: string, updates: [string, string][]): Promise<void>;
  docText(docId: string): Promise<string>;
  appendToDoc(docId: string, text: string): Promise<void>;
}

export interface RegistreSettings { sheetId: string; journalDocId: string; zone: string }

export async function writeToRegistre(r: GroupRequestRow, s: RegistreSettings, g: GoogleCalls): Promise<Record<string, unknown>> {
  if (!s.sheetId) throw new Error("Registre non configuré (REGISTRE_SHEET_ID)");
  const result: Record<string, unknown> = {};

  // 1. Registre: only if this ID is not already there. A line already written for this very request
  //    (a retry after a partial failure) is recognised by its note, which starts with the reception time.
  const mine = registreRow(r, s.zone);
  const notesCol = REGISTRE_COLUMNS.indexOf("Notes");
  const existing = (await g.getValues(s.sheetId, "Registre!A:V")).find((row) => (row[0] ?? "").trim() === r.registreId);
  const exists = Boolean(existing);
  const ours = Boolean(existing && (existing[notesCol] ?? "").startsWith(mine[notesCol].split(".")[0]));
  if (!exists) result.registreRange = await g.appendRow(s.sheetId, "Registre!A:AD", mine);
  result.registre = !exists ? "ajouté" : ours ? "déjà ajouté (nouvel essai)" : "ID déjà présent : aucune ligne ajoutée";

  // 2. Échanges: only if this request's line is not already there (same ID, date and subject).
  const echange = echangeRow(r, s.zone);
  const lines = await g.getValues(s.sheetId, "'Échanges'!A:F");
  const already = lines.some((l) => l[0] === echange[0] && l[1] === echange[1] && l[5] === ECHANGE_SUBJECT && (l[3] ?? "") === echange[3]);
  if (!already) await g.appendRow(s.sheetId, "'Échanges'!A:J", echange);
  result.echanges = already ? "déjà présent" : "ajouté";

  // 3. Journal: only if no entry for this ID yet.
  if (s.journalDocId) {
    const text = await g.docText(s.journalDocId);
    const marker = `Outil de réservation (automatique) — [${r.registreId}]`;
    if (!text.includes(marker)) await g.appendToDoc(s.journalDocId, journalEntry(r, s.zone, !exists || ours));
    result.journal = text.includes(marker) ? "déjà présent" : "ajouté";
  }
  return result;
}

/** Writes the group's folder and sheet links in its Registre line (« Dossier du groupe », « Fiche »), only where empty. */
export async function writeFolderLinks(r: GroupRequestRow, folderLink: string, ficheLink: string, s: RegistreSettings, g: GoogleCalls): Promise<string> {
  const rows = await g.getValues(s.sheetId, "Registre!A:AD");
  const i = rows.findIndex((row) => (row[0] ?? "").trim() === r.registreId);
  if (i < 0) return "ligne pas encore au Registre";
  const col = (name: (typeof REGISTRE_COLUMNS)[number]) => REGISTRE_COLUMNS.indexOf(name);
  const letter = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : "A" + String.fromCharCode(65 + n - 26));
  const updates: [string, string][] = [];
  if (!(rows[i][col("Dossier du groupe")] ?? "").trim()) updates.push([`Registre!${letter(col("Dossier du groupe"))}${i + 1}`, folderLink]);
  if (ficheLink && !(rows[i][col("Fiche")] ?? "").trim()) updates.push([`Registre!${letter(col("Fiche"))}${i + 1}`, ficheLink]);
  if (updates.length) await g.updateCells(s.sheetId, updates);
  return updates.length ? "liens ajoutés au Registre" : "liens déjà présents";
}
