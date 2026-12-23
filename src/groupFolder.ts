// Drive folder for each new group request (JF, 23 Dec. 2026), following the « Groupe générique » rules:
//   « AAMMJJ - Prénom Nom (organisme) »  with its « old » subfolder, and drafts to review before sending:
//     AAMMJJ - fiche groupe - Organisateur.pdf
//     AAMMJJ - échanges - Organisateur.docx       (record of the exchanges, starting with the request)
//     AAMMJJ - T&C - Organisateur.docx            (copy of the Office template of the most likely formula)
//     AAMMJJ - estimé - Organisateur.xlsx         (copy of the Office template, filled)
//   No menu is copied (JF, 23 Dec. 2026): the exact menu is never shared; offers invite the client to see the
//   current menu on lesoiseaux.ca, and the group menu follows later.
// Templates are copied, never rebuilt: only the [fields] and the listed cells change, the layout stays.
// Access: the groups folder is in a shared drive where the app's service account is a member (content manager).

import JSZip from "jszip";
import { DateTime } from "luxon";
import type { GroupRequestRow } from "./groups.js";
import { GROUP_LIMITS, OPTIONS } from "./groups.js";
import { FORMAT_LABELS, frDate, frTime, guestsLabel } from "./groupSheet.js";

export interface FolderSettings {
  parentFolderId: string;      // « Les Oiseaux — Groupes (552) »
  templates: { tcByob: string; tcSalle: string; estime: string; estimeSalle: string };
  menuFolderId: string;        // « Menus / 3 services »
  zone: string;
}

/** Template ids from « Groupe générique / Modèles Office » (pilot defaults, overridable by env). */
export function folderSettings(env: Record<string, string | undefined> = process.env, zone = "America/Toronto"): FolderSettings {
  return {
    parentFolderId: env.DRIVE_GROUPS_FOLDER_ID ?? "1XTboSq1kOKTYT4sMZdaoJeFTFLDDRbXB",
    templates: {
      tcByob: env.TPL_TC_BYOB ?? "1bW3Q5wrA3y1EScoGfNIxBOESReX9SrDf",
      tcSalle: env.TPL_TC_SALLE ?? "1AkfTwR-SNuaeizZA-IL8jNldvrK479tG",
      estime: env.TPL_ESTIME ?? "1-t6fuUdQ-j8UjxxRV5IPHTDInTR5bNe1",
      estimeSalle: env.TPL_ESTIME_SALLE ?? "1029JDnAoAJpXj8_7Ex5Arb51f2UgRXQx",
    },
    menuFolderId: env.DRIVE_MENU_FOLDER_ID ?? "19SXTpwUQEz9nJXjmFCL13MR01hSvuSz-",
    zone,
  };
}

// ---------- Naming and content (pure, tested) ----------

export const yymmdd = (iso: string) => iso.slice(2, 10).replace(/-/g, "");
export const organizer = (r: GroupRequestRow) => (r.organisation ? `${r.contactName} (${r.organisation})` : r.contactName);
const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
export const folderName = (r: GroupRequestRow) => safe(`${yymmdd(r.eventDate)} - ${organizer(r)}`);
export const fileName = (r: GroupRequestRow, what: string, ext: string) => safe(`${yymmdd(r.eventDate)} - ${what} - ${r.contactName}`) + `.${ext}`;

/** Most likely formula: own caterer → room only; anything else → « apportez votre vin » (the most common offer). */
export function likelyFormula(r: GroupRequestRow): "salle" | "byob" {
  return r.eventFormat === "traiteur" ? "salle" : "byob";
}

/**
 * Prices of the event's year (never the year of the request). January and February (from 2027) are quiet
 * months: promotional rate of 59 $ and the room offered (JF, 23 Dec. 2026); the 2027 grid is unchanged otherwise.
 */
export function prices(eventDate: string): { menuByob: number; location: number; promo: boolean } {
  const y = Number(eventDate.slice(0, 4));
  const m = Number(eventDate.slice(5, 7));
  if (y <= 2026) return { menuByob: 55, location: 200, promo: false };
  if (m <= 2) return { menuByob: 59, location: 0, promo: true };
  return { menuByob: 60, location: 250, promo: false };
}

/** T&C clauses rewritten when the room is offered (same wording as the dossier 270130 - Lydia Boivin). */
export const PROMO_TERMS: { edit: Record<string, string>; remove: string[] } = {
  edit: {
    "Les frais de location de la Salle (privatisation) sont de": "Pour les événements de janvier et février, la location de la Salle (privatisation) est offerte : aucuns frais de location ne s'appliquent.",
    "Si les frais ne sont pas reçus à J-15": "La date est confirmée par l'approbation écrite de l'offre par courriel. Sans approbation écrite, le Restaurant communique avec le Client et se réserve le droit d'accepter une autre réservation pour la même date.",
    "Frais de location : selon l'article 4.": "Frais de location : aucuns (location offerte, voir l'article 4).",
    "Annulation par le Client avant J-15": "Annulation par le Client : sans frais. Le Client est prié d'aviser le Restaurant dès que possible, idéalement au plus tard 15 jours avant l'événement (J-15).",
    "L'approbation écrite de l'offre par courriel, ou le paiement": "L'approbation écrite de l'offre par courriel vaut acceptation des présents termes et conditions.",
  },
  remove: ["Les frais de location sont remboursables si", "Annulation par le Client à compter de J-15"],
};

/**
 * Rewrites whole paragraphs of a Word file: a paragraph whose text (bullet and tab aside) starts with a key of
 * `edit` gets the new text in its first text run (format kept, bullet kept); one starting with `remove` is deleted.
 */
export async function rewriteParagraphs(input: Uint8Array, edit: Record<string, string>, remove: string[]): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(input);
  let xml = await zip.file("word/document.xml")!.async("string");
  const textOf = (frag: string) => [...frag.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => unescXml(m[1])).join("");
  xml = xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => {
    const t = textOf(p).replace(/^[•\t \u00a0]+/, "");
    if (remove.some((k) => t.startsWith(k))) return "";
    const key = Object.keys(edit).find((k) => t.startsWith(k));
    if (!key) return p;
    const runs = [...p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)].map((m) => m[0]).filter((r) => r.includes("<w:t") && textOf(r).replace(/[•\t \u00a0]/g, ""));
    if (!runs.length) return p;
    const rPr = runs[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
    let out = p.replace(runs[0], `<w:r>${rPr}<w:t xml:space="preserve">${escXml(edit[key])}</w:t></w:r>`);
    for (const r of runs.slice(1)) out = out.replace(r, "");
    return out;
  });
  zip.file("word/document.xml", xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
export const ROOM_ONLY_PRICE = 1500;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function eventMoment(r: GroupRequestRow, zone: string): string {
  const d = DateTime.fromISO(r.eventDate, { zone }).setLocale("fr-CA").toFormat("cccc d LLLL yyyy");
  return `${cap(d)}, ${r.arrivalTime ? frTime(r.arrivalTime) : "en soirée"}`;
}
export const farAhead = (r: GroupRequestRow, today: string, zone: string) =>
  DateTime.fromISO(r.eventDate, { zone }).diff(DateTime.fromISO(today, { zone }), "months").months > GROUP_LIMITS.farAheadMonths;

export function fieldValues(r: GroupRequestRow, zone: string): Record<string, string> {
  const p = prices(r.eventDate);
  const from = r.arrivalTime ? frTime(r.arrivalTime) : "17 h";
  return {
    "[AAMMJJ]": yymmdd(r.eventDate),
    "[Organisateur]": organizer(r),
    "[Courriel]": r.email || "à préciser",
    "[Téléphone]": r.phone || "à préciser",
    "[Jour date, moment]": eventMoment(r, zone),
    "[Location]": String(p.location),
    "[Horaire de la Salle]": `La Salle est réservée au Client en soirée, à compter de ${from}, selon l'horaire convenu, au plus tard jusqu'à 1 h. Aucun tarif horaire ni consommation minimale ne s'applique.`,
    "[Formule]": "Apportez votre vin",
    "[Menu]": "3 services",
  };
}

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/**
 * Replaces [fields] in a Word file, even when Word split a field over several runs: in each paragraph that
 * holds a field, the whole text goes into its first run (keeping that run's format) and the other runs are emptied.
 */
export async function fillDocx(input: Uint8Array, values: Record<string, string>): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(input);
  const parts = Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n));
  for (const name of parts) {
    let xml = await zip.file(name)!.async("string");
    xml = xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => {
      const runs = [...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => unescXml(m[1]));
      const full = runs.join("");
      if (!Object.keys(values).some((k) => full.includes(k))) return p;
      // Runs before the first « [ » keep their text and format (e.g. a coloured bullet and its tab); the text from
      // there on goes into that run, so a field split by Word over several runs is replaced as a whole.
      const k = runs.findIndex((t, i) => t.includes("[") && Object.keys(values).some((key) => runs.slice(i).join("").includes(key)));
      let tail = runs.slice(k).join("");
      for (const [key, v] of Object.entries(values)) tail = tail.split(key).join(v);
      let i = -1;
      return p.replace(/<w:t(?: [^>]*)?>[\s\S]*?<\/w:t>/g, (m) => {
        i++;
        if (i < k) return m;
        return i === k ? `<w:t xml:space="preserve">${escXml(tail)}</w:t>` : "<w:t></w:t>";
      });
    });
    zip.file(name, xml);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Fills an Excel file: replaces [fields] in its strings and sets numbers in given cells. Formulas are kept
 * and recalculated when the file is opened (fullCalcOnLoad).
 */
export async function fillXlsx(input: Uint8Array, values: Record<string, string>, numbers: Record<string, number>, texts: Record<string, string> = {}): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(input);
  const sst = zip.file("xl/sharedStrings.xml");
  if (sst) {
    let xml = await sst.async("string");
    xml = xml.replace(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => {
      let s = unescXml(t);
      if (!Object.keys(values).some((k) => s.includes(k))) return m;
      for (const [k, v] of Object.entries(values)) s = s.split(k).join(v);
      return `<t xml:space="preserve">${escXml(s)}</t>`;
    });
    zip.file("xl/sharedStrings.xml", xml);
  }
  const sheetName = Object.keys(zip.files).find((n) => /^xl\/worksheets\/sheet1\.xml$/.test(n))!;
  let sheet = await zip.file(sheetName)!.async("string");
  const setCell = (ref: string, inner: (attrs: string) => string) => {
    const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
    if (!re.test(sheet)) throw new Error(`Cellule ${ref} introuvable dans le modèle d'estimé`);
    sheet = sheet.replace(re, (_m, attrs: string) => inner(attrs.replace(/\s+t="[^"]*"/, "")));
  };
  for (const [ref, n] of Object.entries(numbers)) setCell(ref, (a) => `<c r="${ref}"${a}><v>${n}</v></c>`);
  for (const [ref, t] of Object.entries(texts)) setCell(ref, (a) => `<c r="${ref}"${a} t="inlineStr"><is><t xml:space="preserve">${escXml(t)}</t></is></c>`);
  // Drop the cached results of formulas, so every viewer (Excel, Google Drive, LibreOffice) computes them afresh.
  sheet = sheet.replace(/(<c [^>]*>)(<f>[\s\S]*?<\/f>)<v>[\s\S]*?<\/v>/g, "$1$2").replace(/(<c [^>]*?) t="(?:str|n|b|e)"([^>]*>)(<f>)/g, "$1$2$3");
  zip.file(sheetName, sheet);
  const wb = zip.file("xl/workbook.xml");
  if (wb) {
    let xml = await wb.async("string");
    xml = /<calcPr[^>]*\/>/.test(xml)
      ? xml.replace(/<calcPr([^>]*?)\s*\/>/, (_m, a: string) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`)
      : xml.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
    zip.file("xl/workbook.xml", xml);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** A small Word file: the record of exchanges, starting with the request received from the form. */
export async function exchangesDocx(r: GroupRequestRow, zone: string): Promise<Uint8Array> {
  const received = DateTime.fromISO(r.createdAt).setZone(zone).setLocale("fr-CA").toFormat("d LLLL yyyy 'à' HH 'h' mm");
  const para = (t: string, bold = false, size = 22) =>
    `<w:p><w:r><w:rPr>${bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escXml(t)}</w:t></w:r></w:p>`;
  const lines = [
    para(`Échanges — ${organizer(r)} (réf. ${r.registreId})`, true, 32),
    para(`Événement : ${frDate(r.eventDate)} à ${frTime(r.arrivalTime)} · ${guestsLabel(r)} convives · salle privée du 552`),
    para(`Langue du client : ${(r.language || "fr").toUpperCase()}`),
    para(""),
    para(`${received} — Reçu (formulaire web)`, true),
    para(`De : ${r.contactName}${r.email ? ` <${r.email}>` : ""}${r.phone ? ` · ${r.phone}` : ""}`),
    para(`Formule : ${FORMAT_LABELS[r.eventFormat] ?? r.eventFormat}${r.occasion ? ` — ${r.occasion}` : ""}`),
    r.options.length ? para(`Autres besoins : ${r.options.map((o) => (OPTIONS as Record<string, string>)[o] ?? o).join(", ")}`) : "",
    r.dietaryNotes ? para(`Allergies : ${r.dietaryNotes}`) : "",
    r.message ? para(`Message : ${r.message}`) : "",
    para("Suite : réponse sous 48 h (T&C et estimé en brouillon dans ce dossier, à valider avant envoi ; aucun menu joint : inviter le client à consulter le menu actuel sur lesoiseaux.ca)."),
    para(""),
    para("Ajouter ici chaque échange suivant : date — type (courriel, appel, rencontre) — résumé — suite donnée.", false, 18),
  ].filter(Boolean).join("");
  const zip = new JSZip();
  zip.file("[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// ---------- Drive ----------

export interface DriveFile { id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string }
export interface DriveCalls {
  findChild(parentId: string, name: string, folder?: boolean): Promise<DriveFile | null>;
  list(parentId: string): Promise<DriveFile[]>;
  createFolder(parentId: string, name: string): Promise<DriveFile>;
  download(fileId: string): Promise<Uint8Array>;
  upload(parentId: string, name: string, mimeType: string, content: Uint8Array): Promise<DriveFile>;
  copy(fileId: string, parentId: string, name: string): Promise<DriveFile>;
}

export const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  folder: "application/vnd.google-apps.folder",
};

export interface FolderResult { folderId: string; folderLink: string; files: Record<string, string>; skipped: string[] }

/**
 * Creates (or completes, on a retry) the group's folder. Each piece is created only if a file of that name is
 * not already there, so a retry never duplicates anything and a piece JF already edited is never overwritten.
 */
export async function ensureGroupFolder(
  r: GroupRequestRow, s: FolderSettings, d: DriveCalls, sheetPdf: () => Promise<Uint8Array>, today: string,
): Promise<FolderResult> {
  if (!s.parentFolderId) throw new Error("Dossier des groupes non configuré (DRIVE_GROUPS_FOLDER_ID)");
  const name = folderName(r);
  const folder = (r.driveFolderId ? { id: r.driveFolderId, name, mimeType: MIME.folder } : null)
    ?? (await d.findChild(s.parentFolderId, name, true))
    ?? (await d.createFolder(s.parentFolderId, name));
  if (!(await d.findChild(folder.id, "old", true))) await d.createFolder(folder.id, "old");

  const files: Record<string, string> = {};
  const skipped: string[] = [];
  const put = async (key: string, fname: string, make: () => Promise<DriveFile>) => {
    const existing = await d.findChild(folder.id, fname);
    files[key] = (existing ?? (await make())).id;
  };
  const values = fieldValues(r, s.zone);
  const formula = likelyFormula(r);
  const p = prices(r.eventDate);

  await put("fiche", fileName(r, "fiche groupe", "pdf"), async () => d.upload(folder.id, fileName(r, "fiche groupe", "pdf"), MIME.pdf, await sheetPdf()));
  await put("echanges", fileName(r, "échanges", "docx"), async () => d.upload(folder.id, fileName(r, "échanges", "docx"), MIME.docx, await exchangesDocx(r, s.zone)));
  await put("tc", fileName(r, "T&C", "docx"), async () => {
    const tpl = await d.download(formula === "salle" ? s.templates.tcSalle : s.templates.tcByob);
    let doc = await fillDocx(tpl, values);
    if (formula === "byob" && p.location === 0) doc = await rewriteParagraphs(doc, PROMO_TERMS.edit, PROMO_TERMS.remove);
    return d.upload(folder.id, fileName(r, "T&C", "docx"), MIME.docx, doc);
  });
  await put("estime", fileName(r, "estimé", "xlsx"), async () => {
    const guests = r.guestsMax ?? r.guestsMin;
    const tpl = await d.download(formula === "salle" ? s.templates.estimeSalle : s.templates.estime);
    const filled = formula === "salle"
      // Room only: the decoration line (option by our team) is kept at 0 until the client asks for it.
      ? await fillXlsx(tpl, values, { D12: guests, D15: ROOM_ONLY_PRICE, C16: 0, D16: 1000 })
      : await fillXlsx(tpl, values, { D12: guests, D15: p.menuByob, D16: p.location });
    return d.upload(folder.id, fileName(r, "estimé", "xlsx"), MIME.xlsx, filled);
  });

  // No menu (JF, 23 Dec. 2026): the exact menu is never shared; the offer points to the current menu on the site.
  skipped.push("menu (jamais joint : inviter le client à consulter le menu actuel sur lesoiseaux.ca)");
  return { folderId: folder.id, folderLink: `https://drive.google.com/drive/folders/${folder.id}`, files, skipped };
}

/** Real Drive calls as the app's own identity, in a shared drive where it is a member. */
export function driveCalls(token: () => Promise<string>): DriveCalls {
  const api = "https://www.googleapis.com/drive/v3/files";
  const common = "supportsAllDrives=true&includeItemsFromAllDrives=true";
  const fields = "id,name,mimeType,modifiedTime,webViewLink";
  const call = async (url: string, init: RequestInit = {}, what = "Drive") => {
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await token()}`, ...(init.headers ?? {}) } });
    if (!res.ok) throw new Error(`${what} : HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res;
  };
  const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return {
    async findChild(parentId, name, folder) {
      const query = `'${parentId}' in parents and name = '${q(name)}' and trashed = false${folder ? ` and mimeType = '${MIME.folder}'` : ""}`;
      const res = await (await call(`${api}?${common}&fields=files(${fields})&q=${encodeURIComponent(query)}`, {}, "Recherche Drive (dossier partagé avec l'app ?)")).json();
      return res.files?.[0] ?? null;
    },
    async list(parentId) {
      const query = `'${parentId}' in parents and trashed = false`;
      const res = await (await call(`${api}?${common}&pageSize=100&orderBy=modifiedTime desc&fields=files(${fields})&q=${encodeURIComponent(query)}`, {}, "Liste des menus")).json();
      return res.files ?? [];
    },
    async createFolder(parentId, name) {
      return (await call(`${api}?supportsAllDrives=true&fields=${fields}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: MIME.folder, parents: [parentId] }),
      }, "Création du dossier du groupe")).json();
    },
    async download(fileId) {
      return new Uint8Array(await (await call(`${api}/${fileId}?alt=media&supportsAllDrives=true`, {}, "Lecture du modèle")).arrayBuffer());
    },
    async upload(parentId, name, mimeType, content) {
      const boundary = `oiseaux-${Math.random().toString(36).slice(2)}`;
      const meta = JSON.stringify({ name, parents: [parentId], mimeType });
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
        Buffer.from(content),
        Buffer.from(`\r\n--${boundary}--`),
      ]);
      return (await call(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=${fields}`, {
        method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body,
      }, `Dépôt de « ${name} »`)).json();
    },
    async copy(fileId, parentId, name) {
      return (await call(`${api}/${fileId}/copy?supportsAllDrives=true&fields=${fields}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, parents: [parentId] }),
      }, "Copie du menu")).json();
    },
  };
}
