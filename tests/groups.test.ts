import { describe, expect, it } from "vitest";
import { registreId, validateGroupRequest } from "../src/groups.js";

const base = {
  eventDate: "2027-03-12", guestsMin: 20, guestsMax: 25, eventFormat: "souper",
  contactName: "Camille Roy", email: "Camille.Roy@Exemple.ca", consent: true, contactPrefs: ["courriel"],
};
const ctx = { today: "2027-01-10", zone: "America/Toronto" };

describe("group request form", () => {
  it("accepts a normal request and cleans it", () => {
    const r = validateGroupRequest({ ...base, options: ["gateau", "nope"] }, ctx);
    expect(r.ok).toBe(true);
    expect(r.value?.email).toBe("camille.roy@exemple.ca");
    expect(r.value?.options).toEqual(["gateau"]);
    expect(r.notices).toEqual([]);
  });

  it("requires date, guests, format, name, email, a contact preference and consent — never drinks", () => {
    const r = validateGroupRequest({}, ctx);
    expect(Object.keys(r.errors).sort()).toEqual(["consent", "contactName", "contactPrefs", "email", "eventDate", "eventFormat", "guestsMin"].sort());
  });

  it("phone or SMS preference needs a phone number; a call needs the best time", () => {
    let r = validateGroupRequest({ ...base, contactPrefs: ["sms"] }, ctx);
    expect(r.errors.phone).toBeTruthy();
    r = validateGroupRequest({ ...base, contactPrefs: ["telephone"], phone: "514 555-1234" }, ctx);
    expect(r.errors.callTime).toBeTruthy();
    r = validateGroupRequest({ ...base, contactPrefs: ["telephone", "courriel"], phone: "514 555-1234", callTime: "soir" }, ctx);
    expect(r.ok).toBe(true);
    expect(r.value?.callTime).toBe("soir");
  });

  it("promotional consents are separate, off unless ticked, and SMS promo needs a phone", () => {
    expect(validateGroupRequest(base, ctx).value).toMatchObject({ promoEmail: false, promoSms: false });
    expect(validateGroupRequest({ ...base, promoSms: true }, ctx).errors.phone).toBeTruthy();
    expect(validateGroupRequest({ ...base, promoEmail: true }, ctx).value?.promoEmail).toBe(true);
  });

  it("below 8 guests: accepted, with a notice pointing to a regular table", () => {
    const r = validateGroupRequest({ ...base, guestsMin: 6, guestsMax: 6 }, ctx);
    expect(r.ok).toBe(true);
    expect(r.notices.join()).toContain("à partir de 8");
  });

  it("refuses a past date", () => {
    expect(validateGroupRequest({ ...base, eventDate: "2027-01-01" }, ctx).errors.eventDate).toBeTruthy();
  });

  it("over 35 guests: accepted, with a notice about the room's capacity", () => {
    const r = validateGroupRequest({ ...base, guestsMin: 36, guestsMax: 40 }, ctx);
    expect(r.ok).toBe(true);
    expect(r.notices.join()).toContain("35 convives");
  });

  it("more than three months ahead: notice that the menu comes later", () => {
    const r = validateGroupRequest({ ...base, eventDate: "2027-07-15" }, ctx);
    expect(r.notices.join()).toContain("plus de trois mois");
  });

  it("builds the Registre ID like the Registre does", () => {
    expect(registreId("2027-03-12", "Camille Roy")).toBe("2027-03-12-ROY");
    expect(registreId("2027-03-12", "Élise Côté-Brûlé")).toBe("2027-03-12-BRU");
    expect(registreId("2027-03-12", "Al")).toBe("2027-03-12-ALX");
  });

  it("answers in English when the form is in English, and keeps the language on the request", () => {
    const bad = validateGroupRequest({ language: "en" }, ctx);
    expect(bad.errors.contactName).toBe("Your name is required.");
    expect(bad.errors.consent).toMatch(/consent/);
    const ok = validateGroupRequest({ ...base, language: "en", eventDate: "2027-12-12" }, ctx);
    expect(ok.value?.language).toBe("en");
    expect(ok.notices[0]).toMatch(/^Your event is more than three months away/);
    const staff = validateGroupRequest({ language: "en" }, { ...ctx, staff: true });
    expect(staff.errors.contactName).toBe("Votre nom est requis.");
  });

  it("no longer accepts the cocktail (bouchées) format", () => {
    expect(validateGroupRequest({ ...base, eventFormat: "cocktail" }, ctx).errors.eventFormat).toBeTruthy();
  });

  it("no longer accepts the concert format; live musicians and the group's own music are two separate options", () => {
    expect(validateGroupRequest({ ...base, eventFormat: "concert" }, ctx).errors.eventFormat).toBeTruthy();
    const r = validateGroupRequest({ ...base, options: ["musiciens", "musique_perso"] }, ctx);
    expect(r.value?.options).toEqual(["musiciens", "musique_perso"]);
  });
});
