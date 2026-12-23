// One-page printable group sheet (Letter), in Les Oiseaux's black-and-white style.
// Built with pdf-lib and the standard PDF fonts, so nothing to install on the server.

import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { DateTime } from "luxon";
import type { GroupRequestRow } from "./groups.js";
import { CALL_TIMES, CONTACT_PREFS, OPTIONS } from "./groups.js";

export const FORMAT_LABELS: Record<string, string> = {
  souper: "Souper servi à table", cocktail: "Cocktail dînatoire (bouchées)", traiteur: "Avec leur traiteur", concert: "Concert", autre: "Autre",
};
const DRINKS_LABELS: Record<string, string> = { apportez: "Apportent leurs boissons", service: "Service du vin", a_discuter: "À discuter" };

const PAGE = { w: 612, h: 792 }; // Letter, in points
const M = 54; // margins
const BLACK = rgb(0, 0, 0);
const GREY = rgb(0.38, 0.38, 0.38);
const LINE = rgb(0.8, 0.8, 0.8);

export function frDate(iso: string): string {
  const d = DateTime.fromISO(iso, { locale: "fr-CA" });
  const s = d.toFormat(d.day === 1 ? "cccc d'er' LLLL yyyy" : "cccc d LLLL yyyy");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function frTime(hhmm: string | null): string {
  if (!hhmm) return "—";
  const [h, m] = hhmm.split(":");
  return m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

export function guestsLabel(r: Pick<GroupRequestRow, "guestsMin" | "guestsMax">): string {
  return r.guestsMin === r.guestsMax ? `${r.guestsMin}` : `${r.guestsMin} à ${r.guestsMax}`;
}

export function contactPrefsLabel(r: Pick<GroupRequestRow, "contactPrefs" | "callTime">): string {
  const prefs = r.contactPrefs.map((p) => (CONTACT_PREFS as Record<string, string>)[p] ?? p).join(", ") || "—";
  const call = r.callTime ? ` — appeler : ${((CALL_TIMES as Record<string, string>)[r.callTime] ?? r.callTime).toLowerCase()}` : "";
  return prefs + call;
}

export function promoLabel(r: Pick<GroupRequestRow, "promoEmail" | "promoSms">): string {
  const yes = [r.promoEmail && "courriels", r.promoSms && "textos"].filter(Boolean);
  return yes.length ? `Oui : ${yes.join(" et ")}` : "Non";
}

/** Keeps only characters the standard PDF fonts can draw (accents are fine; emoji are not). */
function drawable(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC").replace(/\r/g, "")) {
    if (ch === "\n") { out += ch; continue; }
    try { font.encodeText(ch); out += ch; } catch { out += "?"; }
  }
  return out;
}

function wrap(font: PDFFont, text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of drawable(font, text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) <= width) { line = tryLine; continue; }
      if (line) lines.push(line);
      line = word;
      while (font.widthOfTextAtSize(line, size) > width) { // a single very long word
        let cut = line.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

export interface SheetOptions {
  receivedAt: string;   // ISO instant
  zone: string;
  staffUrl?: string;
}

export async function buildGroupSheetPdf(r: GroupRequestRow, opts: SheetOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Fiche groupe ${r.registreId} — ${r.contactName}`);
  pdf.setAuthor("Les Oiseaux de Passage");
  const page: PDFPage = pdf.addPage([PAGE.w, PAGE.h]);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = PAGE.w - 2 * M;
  let y = PAGE.h - M;

  // Header band
  page.drawRectangle({ x: 0, y: PAGE.h - 96, width: PAGE.w, height: 96, color: BLACK });
  const brand = "LES OISEAUX DE PASSAGE";
  page.drawText(brand, { x: (PAGE.w - serifBold.widthOfTextAtSize(brand, 22)) / 2, y: PAGE.h - 48, size: 22, font: serifBold, color: rgb(1, 1, 1) });
  const sub = "Fiche de demande de groupe · Salle privée du 552";
  page.drawText(sub, { x: (PAGE.w - serif.widthOfTextAtSize(sub, 12)) / 2, y: PAGE.h - 72, size: 12, font: serif, color: rgb(1, 1, 1) });
  y = PAGE.h - 96 - 30;

  // Reference + received
  page.drawText(drawable(sansBold, `Réf. ${r.registreId}`), { x: M, y, size: 14, font: sansBold, color: BLACK });
  const received = `Reçue le ${DateTime.fromISO(opts.receivedAt).setZone(opts.zone).setLocale("fr-CA").toFormat("d LLLL yyyy 'à' HH 'h' mm")}`;
  page.drawText(received, { x: PAGE.w - M - sans.widthOfTextAtSize(received, 10), y: y + 2, size: 10, font: sans, color: GREY });
  y -= 26;
  page.drawText(drawable(serifBold, r.contactName + (r.organisation ? ` — ${r.organisation}` : "")), { x: M, y, size: 18, font: serifBold, color: BLACK });
  y -= 14;

  const section = (title: string) => {
    y -= 18;
    page.drawText(title.toUpperCase(), { x: M, y, size: 9, font: sansBold, color: GREY });
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE.w - M, y }, thickness: 0.6, color: LINE });
    y -= 14;
  };
  const LABEL_W = 150;
  const row = (label: string, value: string, maxLines = 3) => {
    page.drawText(label, { x: M, y, size: 10, font: sansBold, color: BLACK });
    const lines = wrap(sans, value || "—", 10.5, width - LABEL_W);
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines) shown[maxLines - 1] = shown[maxLines - 1].replace(/.{0,3}$/, "…");
    for (const l of shown) {
      page.drawText(l, { x: M + LABEL_W, y, size: 10.5, font: sans, color: BLACK });
      y -= 14;
    }
    y -= 2;
  };

  section("Événement");
  row("Date", frDate(r.eventDate));
  if (r.alternateDate) row("Date de rechange", frDate(r.alternateDate));
  row("Heure d'arrivée", frTime(r.arrivalTime));
  row("Convives", guestsLabel(r));
  row("Occasion", r.occasion ?? "—");
  row("Formule", FORMAT_LABELS[r.eventFormat] ?? r.eventFormat);
  if (r.drinks) row("Boissons", DRINKS_LABELS[r.drinks] ?? r.drinks);

  section("Besoins");
  row("Autres besoins", r.options.length ? r.options.map((o) => (OPTIONS as Record<string, string>)[o] ?? o).join(", ") : "Aucun");
  if (r.options.includes("musiciens")) row("À prévoir", "Repas des musiciens");
  row("Allergies / restrictions", r.dietaryNotes ?? "Aucune indiquée", 4);

  section("Message du client");
  const messageLines = wrap(sans, r.message ?? "—", 10.5, width);
  const maxMsg = 9;
  const msgShown = messageLines.slice(0, maxMsg);
  if (messageLines.length > maxMsg) msgShown[maxMsg - 1] = "… (message complet dans l'écran des demandes de groupe)";
  for (const l of msgShown) {
    page.drawText(l, { x: M, y, size: 10.5, font: sans, color: BLACK });
    y -= 14;
  }

  section("Coordonnées");
  row("Courriel", r.email || "—");
  row("Téléphone", r.phone ?? "—");
  row("Préférence de contact", contactPrefsLabel(r));
  row("Promotions", promoLabel(r));
  row("Source", r.source);

  // Footer
  const foot = "Les Oiseaux de Passage · 554–552, avenue Duluth Est, Montréal · 514 849-8844";
  page.drawLine({ start: { x: M, y: 50 }, end: { x: PAGE.w - M, y: 50 }, thickness: 0.6, color: LINE });
  page.drawText(foot, { x: (PAGE.w - sans.widthOfTextAtSize(foot, 8.5)) / 2, y: 36, size: 8.5, font: sans, color: GREY });

  return pdf.save();
}
