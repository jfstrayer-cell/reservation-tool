import { describe, expect, it } from "vitest";
import { ECHANGE_SUBJECT, GoogleCalls, REGISTRE_COLUMNS, registreRow, writeToRegistre } from "../src/registre.js";
import type { GroupRequestRow } from "../src/groups.js";

const zone = "America/Toronto";
const row: GroupRequestRow = {
  id: "r1", registreId: "2027-03-12-ROY", status: "demande", eventDate: "2027-03-12", alternateDate: null, arrivalTime: "18:30",
  guestsMin: 20, guestsMax: 25, occasion: "50e anniversaire", eventFormat: "souper", drinks: null, options: ["gateau"],
  dietaryNotes: "Sans gluten x2", message: "Merci !", contactName: "Camille Roy", organisation: null, email: "camille@exemple.ca",
  phone: "514 555-1234", language: "fr", source: "formulaire web", createdAt: "2026-12-17T10:15:00.000Z", handledAt: null,
  contactPrefs: ["courriel"], callTime: null, promoEmail: false, promoSms: false,
};
const settings = { sheetId: "sheet", journalDocId: "doc", zone };

function fakeGoogle(failDocOnce = false) {
  const sheets: Record<string, string[][]> = {
    Registre: [[...REGISTRE_COLUMNS], ["2026-11-14-WAT", "2026-11-14 Sat"]],
    "Échanges": [["ID événement", "Date", "Type", "De", "À", "Objet", "Demandes / contenu", "Réponse ou suite donnée", "Fil Gmail (ID)", "Message Gmail (ID)"]],
  };
  let doc = "JOURNAL DES CHANGEMENTS — GROUPES 552\n";
  let docFailures = failDocOnce ? 1 : 0;
  const tab = (range: string) => range.split("!")[0].replace(/'/g, "");
  const g: GoogleCalls = {
    async getValues(_id, range) { return sheets[tab(range)].map((r) => [...r]); },
    async appendRow(_id, range, r) { sheets[tab(range)].push(r); return `${tab(range)}!A${sheets[tab(range)].length}`; },
    async docText() { return doc; },
    async appendToDoc(_id, text) { if (docFailures-- > 0) throw new Error("Docs indisponible"); doc += text; },
    async updateCells(_id, updates) { for (const [range, v] of updates) { const m = /!([A-Z]+)(\d+)$/.exec(range)!; const col = m[1].length === 1 ? m[1].charCodeAt(0) - 65 : 26 + m[1].charCodeAt(1) - 65; const t = sheets[tab(range)]; t[Number(m[2]) - 1][col] = v; } },
  };
  return { g, sheets, doc: () => doc };
}

describe("Registre des groupes", () => {
  it("fills the 30 columns in the Registre's order, status « Demande », J-15 and J-7 computed", () => {
    const cells = registreRow(row, zone);
    expect(cells).toHaveLength(30);
    const at = (c: (typeof REGISTRE_COLUMNS)[number]) => cells[REGISTRE_COLUMNS.indexOf(c)];
    expect(at("ID")).toBe("2027-03-12-ROY");
    expect(at("Date")).toBe("2027-03-12 Fri");
    expect(at("Moment")).toBe("Soir, arrivée 18 h 30");
    expect(at("Client / organisme")).toBe("50e anniversaire");
    expect(at("Convives prévus")).toBe("20-25");
    expect(at("Statut")).toBe("Demande");
    expect(at("Langue")).toBe("FR");
    expect(registreRow({ ...row, language: "en" }, "America/Toronto")[REGISTRE_COLUMNS.indexOf("Langue")]).toBe("EN");
    expect(at("J-15")).toBe("2027-02-25");
    expect(at("J-7")).toBe("2027-03-05");
    expect(at("Salle")).toBe("552");
    expect(at("Source de la demande")).toBe("Formulaire web (lesoiseaux.ca/groupes)");
    expect(at("Options demandées")).toBe("Gâteau apporté");
    expect(at("Dernier échange le")).toBe("2026-12-17");
    expect(at("Notes")).toMatch(/^Demande reçue par le formulaire web le 17 décembre 2026 à 05 h 15\./);
  });

  it("adds the Registre line, the Échanges line and the Journal entry once", async () => {
    const f = fakeGoogle();
    const res = await writeToRegistre(row, settings, f.g);
    expect(res).toMatchObject({ registre: "ajouté", echanges: "ajouté", journal: "ajouté" });
    expect(f.sheets.Registre).toHaveLength(3);
    expect(f.sheets["Échanges"][1][5]).toBe(ECHANGE_SUBJECT);
    expect(f.doc()).toContain("[2027-03-12-ROY]");
    // A second run (retry) adds nothing.
    await writeToRegistre(row, settings, f.g);
    expect(f.sheets.Registre).toHaveLength(3);
    expect(f.sheets["Échanges"]).toHaveLength(2);
    expect(f.doc().match(/\[2027-03-12-ROY\]/g)).toHaveLength(1);
  });

  it("after a partial failure, the retry finishes the work without duplicates", async () => {
    const f = fakeGoogle(true);
    await expect(writeToRegistre(row, settings, f.g)).rejects.toThrow("Docs indisponible");
    expect(f.sheets.Registre).toHaveLength(3);
    const res = await writeToRegistre(row, settings, f.g);
    expect(res).toMatchObject({ registre: "déjà ajouté (nouvel essai)", echanges: "déjà présent", journal: "ajouté" });
    expect(f.sheets.Registre).toHaveLength(3);
    expect(f.sheets["Échanges"]).toHaveLength(2);
    expect(f.doc()).toContain("ligne 2027-03-12-ROY ajoutée au Registre");
  });

  it("an ID already in the Registre (another group) is not overwritten nor duplicated", async () => {
    const f = fakeGoogle();
    f.sheets.Registre.push(["2027-03-12-ROY", "2027-03-12 Fri", "", "Autre groupe", "Paul Roy"]);
    const res = await writeToRegistre(row, settings, f.g);
    expect(res.registre).toBe("ID déjà présent : aucune ligne ajoutée");
    expect(f.sheets.Registre).toHaveLength(3); // header + WAT + the other group: nothing added
    expect(f.doc()).toContain("existait déjà au Registre");
  });

  it("refuses to run without the Registre's ID", async () => {
    await expect(writeToRegistre(row, { ...settings, sheetId: "" }, fakeGoogle().g)).rejects.toThrow("REGISTRE_SHEET_ID");
  });
});
