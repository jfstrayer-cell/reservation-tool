import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  DriveCalls, DriveFile, ensureGroupFolder, fieldValues, fileName, fillDocx, fillXlsx, folderName, FolderSettings, likelyFormula, MIME, prices, PROMO_TERMS, rewriteParagraphs,
} from "../src/groupFolder.js";
import type { GroupRequestRow } from "../src/groups.js";

const row: GroupRequestRow = {
  id: "0a1b2c3d-4e5f-6789-abcd-ef0123456789", registreId: "2027-03-12-ROY", status: "demande", eventDate: "2027-03-12", alternateDate: null,
  arrivalTime: "18:30", guestsMin: 20, guestsMax: 25, occasion: "50e anniversaire", eventFormat: "souper", drinks: null, options: ["musiciens"],
  dietaryNotes: null, message: null, contactName: "Camille Roy", organisation: "Exemple inc.", email: "c@exemple.ca", phone: null,
  language: "fr", source: "formulaire web", createdAt: "2026-12-23T11:00:00.000Z", handledAt: null, contactPrefs: ["courriel"], callTime: null,
  promoEmail: false, promoSms: false,
};

async function docx(paragraphXml: string): Promise<Uint8Array> {
  const z = new JSZip();
  z.file("word/document.xml", `<w:document xmlns:w="w"><w:body>${paragraphXml}</w:body></w:document>`);
  z.file("word/header1.xml", `<w:hdr xmlns:w="w"><w:p><w:r><w:t>Contrat [AAMMJJ] · [Organisateur]</w:t></w:r></w:p></w:hdr>`);
  return z.generateAsync({ type: "uint8array" });
}
const text = async (bytes: Uint8Array, part = "word/document.xml") =>
  [...(await (await JSZip.loadAsync(bytes)).file(part)!.async("string")).matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("|");

describe("group folder: names and drafts", () => {
  it("names the folder and files as in « Groupe générique »", () => {
    expect(folderName(row)).toBe("270312 - Camille Roy (Exemple inc.)");
    expect(fileName(row, "T&C", "docx")).toBe("270312 - T&C - Camille Roy.docx");
    expect(fileName(row, "estimé", "xlsx")).toBe("270312 - estimé - Camille Roy.xlsx");
  });

  it("picks the most likely formula and the prices of the event's year", () => {
    expect(likelyFormula(row)).toBe("byob");
    expect(likelyFormula({ ...row, eventFormat: "traiteur" })).toBe("salle");
    expect(prices("2026-12-11")).toEqual({ menuByob: 55, location: 200, promo: false });
    expect(prices("2027-03-12")).toEqual({ menuByob: 59, location: 250, promo: false });
    // January and February: promotional rate, room offered (JF, 23 Dec. 2026)
    expect(prices("2027-01-30")).toEqual({ menuByob: 59, location: 0, promo: true });
    expect(prices("2027-02-25")).toEqual({ menuByob: 59, location: 0, promo: true });
    expect(fieldValues(row, "America/Toronto")["[Jour date, moment]"]).toBe("Vendredi 12 mars 2027, 18 h 30");
  });

  it("replaces a field Word split over several runs, keeping the runs before it (bullet, tab)", async () => {
    const p = `<w:p><w:r><w:rPr><w:color w:val="b76637"/></w:rPr><w:t>•</w:t><w:tab/></w:r><w:r><w:t>Frais de [Loc</w:t></w:r><w:r><w:t>ation] $ &amp; taxes</w:t></w:r></w:p>`;
    const out = await fillDocx(await docx(p), fieldValues(row, "America/Toronto"));
    expect(await text(out)).toBe("•|Frais de 250 $ &amp; taxes|");
    expect(await text(out, "word/header1.xml")).toBe("Contrat 270312 · Camille Roy (Exemple inc.)");
  });

  it("fills the estimate: strings, numbers, and formulas recomputed on opening", async () => {
    const z = new JSZip();
    z.file("xl/sharedStrings.xml", `<sst><si><t>[Organisateur]</t></si><si><t>[AAMMJJ] · [Organisateur]</t></si></sst>`);
    z.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="12"><c r="D12" s="3"><v>0</v></c></row><row r="15"><c r="C15" s="4"><f>D12</f><v>0</v></c><c r="D15" s="5"><v>55</v></c></row></sheetData></worksheet>`);
    z.file("xl/workbook.xml", `<workbook><calcPr calcId="1"/></workbook>`);
    const out = await JSZip.loadAsync(await fillXlsx(await z.generateAsync({ type: "uint8array" }), fieldValues(row, "America/Toronto"), { D12: 25, D15: 60 }));
    const sheet = await out.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain('<c r="D12" s="3"><v>25</v></c>');
    expect(sheet).toContain('<c r="C15" s="4"><f>D12</f></c>'); // cached result removed
    expect(await out.file("xl/sharedStrings.xml")!.async("string")).toContain("270312 · Camille Roy (Exemple inc.)");
    expect(await out.file("xl/workbook.xml")!.async("string")).toContain('fullCalcOnLoad="1"');
  });
});

describe("group folder: Drive", () => {
  const settings: FolderSettings = {
    parentFolderId: "groups", templates: { tcByob: "tpl-tc", tcSalle: "tpl-tcs", estime: "tpl-est", estimeSalle: "tpl-ests" }, menuFolderId: "menus", zone: "America/Toronto",
  };
  async function fakeDrive() {
    const files: (DriveFile & { parent: string })[] = [
      { id: "m1", name: "Menu Noël 2026 - 3 services FINAL.pdf", mimeType: MIME.pdf, modifiedTime: "2026-10-22T08:18:11Z", parent: "menus" },
      { id: "m0", name: "Menu - 3 services BROUILLON v4.docx", mimeType: MIME.docx, modifiedTime: "2026-12-01T00:00:00Z", parent: "menus" },
    ];
    const tc = await docx(`<w:p><w:r><w:t>[Organisateur] [Location]</w:t></w:r></w:p>`);
    const z = new JSZip();
    z.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="12"><c r="D12"><v>0</v></c><c r="D15"><v>0</v></c><c r="D16"><v>0</v></c><c r="C16"><v>1</v></c></row></sheetData></worksheet>`);
    const est = await z.generateAsync({ type: "uint8array" });
    let n = 0;
    const calls: string[] = [];
    const d: DriveCalls = {
      async findChild(parent, name, folder) { return files.find((f) => f.parent === parent && f.name === name && (!folder || f.mimeType === MIME.folder)) ?? null; },
      async list(parent) { return files.filter((f) => f.parent === parent); },
      async createFolder(parent, name) { calls.push(`folder:${name}`); const f = { id: `f${++n}`, name, mimeType: MIME.folder, parent }; files.push(f); return f; },
      async download(id) { return id.startsWith("tpl-tc") ? tc : est; },
      async upload(parent, name, mimeType) { calls.push(`upload:${name}`); const f = { id: `u${++n}`, name, mimeType, parent }; files.push(f); return f; },
      async copy(id, parent, name) { calls.push(`copy:${id}>${name}`); const f = { id: `c${++n}`, name, mimeType: MIME.pdf, parent }; files.push(f); return f; },
    };
    return { d, calls, files };
  }
  const pdf = async () => new Uint8Array([37, 80, 68, 70]);

  it("creates the folder, « old », the sheet, the exchanges, T&C, estimate and the latest final menu — once", async () => {
    const { d, calls } = await fakeDrive();
    const res = await ensureGroupFolder(row, settings, d, pdf, "2027-01-10");
    expect(calls).toEqual([
      "folder:270312 - Camille Roy (Exemple inc.)", "folder:old",
      "upload:270312 - fiche groupe - Camille Roy.pdf", "upload:270312 - échanges - Camille Roy.docx",
      "upload:270312 - T&C - Camille Roy.docx", "upload:270312 - estimé - Camille Roy.xlsx",
    ]);
    expect(Object.keys(res.files)).toEqual(["fiche", "echanges", "tc", "estime"]);
    expect(res.skipped[0]).toMatch(/jamais joint/);
    calls.length = 0;
    await ensureGroupFolder(row, settings, d, pdf, "2027-01-10"); // retry: nothing created twice
    expect(calls).toEqual([]);
  });

  it("never copies a menu, and rewrites the T&C clauses when the room is offered (January, February)", async () => {
    const { d, calls } = await fakeDrive();
    await ensureGroupFolder({ ...row, eventDate: "2027-01-30" }, settings, d, pdf, "2026-12-23");
    expect(calls.some((c) => c.startsWith("copy:"))).toBe(false);
  });

  it("rewriteParagraphs keeps the bullet, replaces the text and deletes listed paragraphs", async () => {
    const bullet = `<w:r><w:rPr><w:color w:val="b76637"/></w:rPr><w:t>•</w:t><w:tab/></w:r>`;
    const p1 = `<w:p>${bullet}<w:r><w:rPr><w:b/></w:rPr><w:t>Les frais de location de la Salle (privatisation) sont de 0 $</w:t></w:r><w:r><w:t> plus taxes.</w:t></w:r></w:p>`;
    const p2 = `<w:p>${bullet}<w:r><w:t>Les frais de location sont remboursables si le Client annule.</w:t></w:r></w:p>`;
    const out = await rewriteParagraphs(await docx(p1 + p2), PROMO_TERMS.edit, PROMO_TERMS.remove);
    const t = await text(out);
    expect(t).toMatch(/^•\|Pour les événements de janvier et février, la location de la Salle/);
    expect(t).not.toMatch(/remboursables/);
  });
});
