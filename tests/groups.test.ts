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

  it("answers an English request in English and keeps the language", () => {
    const missing = validateGroupRequest({ language: "en" }, ctx);
    expect(missing.errors.contactName).toBe("Your name is required.");
    expect(missing.errors.consent).toContain("consent");
    const big = validateGroupRequest({ ...base, guestsMax: 50, language: "en" }, ctx);
    expect(big.notices.join()).toContain("up to 35 guests");
    expect(big.value?.language).toBe("en");
    // The staff screen stays in French whatever the guest's language.
    expect(validateGroupRequest({ language: "en" }, { ...ctx, staff: true }).errors.contactName).toBe("Votre nom est requis.");
  });
});
