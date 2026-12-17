import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildGroupSheetPdf } from "../src/groupSheet.js";
import { buildNotification, notificationSubject, notifySettings } from "../src/groupJobs.js";
import { buildMime } from "../src/google.js";
import type { GroupRequestRow } from "../src/groups.js";

const row: GroupRequestRow = {
  id: "00000000-0000-0000-0000-000000000001", registreId: "2027-03-12-ROY", status: "demande", eventDate: "2027-03-12", alternateDate: "2027-03-13",
  arrivalTime: "18:30", guestsMin: 20, guestsMax: 25, occasion: "50e anniversaire", eventFormat: "souper", drinks: null,
  options: ["gateau", "musiciens"], dietaryNotes: "Deux personnes sans gluten, une allergie aux noix", message: "Bonjour ! Nous aimerions une soirée chaleureuse.",
  contactName: "Camille Roy", organisation: "Famille Roy", email: "camille.roy@exemple.ca", phone: "514 555-1234", language: "fr",
  source: "formulaire web", createdAt: "2026-12-17T10:15:00.000Z", handledAt: null, contactPrefs: ["telephone", "courriel"], callTime: "soir",
  promoEmail: true, promoSms: false,
};
const settings = { ...notifySettings({ GROUP_NOTIFY_TO: "jfstrayer@lesoiseaux.ca", APP_BASE_URL: "https://exemple.run.app/" }), zone: "America/Toronto" };

describe("group sheet (PDF)", () => {
  it("is a single Letter page", async () => {
    const doc = await PDFDocument.load(await buildGroupSheetPdf(row, { receivedAt: row.createdAt, zone: "America/Toronto" }));
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect([width, height]).toEqual([612, 792]);
  });

  it("stays on one page with very long text, emoji and missing fields", async () => {
    const long = { ...row, message: "Très long message 🎉 ".repeat(400), dietaryNotes: "x".repeat(900), organisation: null, phone: null,
      alternateDate: null, arrivalTime: null, occasion: null, options: [], callTime: null };
    const doc = await PDFDocument.load(await buildGroupSheetPdf(long, { receivedAt: row.createdAt, zone: "America/Toronto" }));
    expect(doc.getPageCount()).toBe(1);
  });
});

describe("email to the team", () => {
  it("writes French dates, with 1er", async () => {
    const { frDate } = await import("../src/groupSheet.js");
    expect(frDate("2027-01-01")).toBe("Vendredi 1er janvier 2027");
    expect(frDate("2027-03-12")).toBe("Vendredi 12 mars 2027");
  });

  it("has the agreed subject and goes only to the configured recipients", async () => {
    expect(notificationSubject(row)).toBe("Nouvelle demande de groupe — Vendredi 12 mars 2027 — 20 à 25 convives — Camille Roy");
    const m = await buildNotification(row, settings);
    expect(m.to).toEqual(["jfstrayer@lesoiseaux.ca"]);
    expect(m.cc).toEqual([]);
    expect(m.from).toBe("jfstrayer@lesoiseaux.ca");
    expect(m.text).toContain("Préfère être joint par : Appel téléphonique, Courriel — appeler : soir");
    expect(m.text).toContain("https://exemple.run.app/staff/groupes");
    expect(m.attachments?.[0].filename).toBe("Fiche groupe 2027-03-12-ROY - Camille Roy.pdf");
  });

  it("builds a valid MIME message with UTF-8 subject and the PDF attached", async () => {
    const mime = buildMime(await buildNotification(row, settings));
    expect(mime).toMatch(/^From: jfstrayer@lesoiseaux.ca\r\nTo: jfstrayer@lesoiseaux.ca\r\nSubject: =\?UTF-8\?B\?/);
    expect(mime).not.toMatch(/\r\nCc:/);
    expect(mime).toContain('Content-Type: application/pdf; name="Fiche groupe 2027-03-12-ROY - Camille Roy.pdf"');
  });
});
