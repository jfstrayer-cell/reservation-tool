import { describe, expect, it } from "vitest";
import { calendarEvent, calendarEventId, CalendarCalls, syncCalendarEvent, cleanupCalendarEvent } from "../src/calendar.js";
import type { GroupRequestRow } from "../src/groups.js";

const row: GroupRequestRow = {
  id: "0a1b2c3d-4e5f-6789-abcd-ef0123456789", registreId: "2027-03-12-ROY", status: "demande", eventDate: "2027-03-12", alternateDate: null,
  arrivalTime: "18:30", guestsMin: 20, guestsMax: 25, occasion: "50e anniversaire", eventFormat: "souper", drinks: null, options: [],
  dietaryNotes: null, message: null, contactName: "Camille Roy", organisation: null, email: "camille@exemple.ca", phone: null, language: "fr",
  source: "formulaire web", createdAt: "2026-12-17T10:15:00.000Z", handledAt: null, contactPrefs: ["courriel"], callTime: null, promoEmail: false, promoSms: false,
};
const s = { calendarId: "cal@group.calendar.google.com", zone: "America/Toronto", baseUrl: "https://app.example", durationHours: 4, defaultTime: "18:00" };

describe("calendar event", () => {
  it("[EN ATTENTE] (temporary entry), tentative yellow, 4 h from the arrival time, Montréal time", () => {
    const e = calendarEvent(row, s);
    expect(e.summary).toBe("[EN ATTENTE] Groupe de 20 à 25 — 50e anniversaire — Camille Roy");
    expect(e.start).toEqual({ dateTime: "2027-03-12T18:30:00-05:00", timeZone: "America/Toronto" });
    expect(e.end.dateTime).toBe("2027-03-12T22:30:00-05:00");
    expect(e).toMatchObject({ status: "tentative", colorId: "5" });
    expect(e.description).toContain("https://app.example/staff/groupes");
  });

  it("follows the status: confirmed → [CONFIRMÉ] green; cancelled → [ANNULÉ] grey and free", () => {
    expect(calendarEvent({ ...row, status: "confirmee" }, s)).toMatchObject({ summary: expect.stringMatching(/^\[CONFIRMÉ\]/), colorId: "10", status: "confirmed" });
    expect(calendarEvent({ ...row, status: "annulee" }, s)).toMatchObject({ summary: expect.stringMatching(/^\[ANNULÉ\]/), colorId: "8", transparency: "transparent" });
  });

  it("uses 18 h by default when no time was given, and leaves out a missing occasion", () => {
    const e = calendarEvent({ ...row, arrivalTime: null, occasion: null, guestsMax: 20 }, s);
    expect(e.summary).toBe("[EN ATTENTE] Groupe de 20 — Camille Roy");
    expect(e.start.dateTime).toBe("2027-03-12T18:00:00-05:00");
  });

  it("has a stable id Google accepts (base32hex), so a retry never duplicates", () => {
    expect(calendarEventId(row.id)).toBe("grp0a1b2c3d4e5f6789abcdef0123456789");
    expect(calendarEventId(row.id)).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it("creates the event once, then updates it when the status changes", async () => {
    const store = new Map<string, Record<string, unknown>>();
    const calls: string[] = [];
    const c: CalendarCalls = {
      async get(_cal, id) { calls.push("get"); return store.get(id) ?? null; },
      async insert(_cal, ev) { calls.push("insert"); store.set(ev.id as string, ev); return { ...ev, htmlLink: "x" }; },
      async patch(_cal, id, ev) { calls.push("patch"); store.set(id, { ...store.get(id), ...ev }); return { htmlLink: "x" }; },
      async remove(_cal, id) { calls.push("remove"); store.delete(id); },
    };
    expect((await syncCalendarEvent(row, s, c)).action).toBe("créé");
    expect((await syncCalendarEvent({ ...row, status: "confirmee" }, s, c)).action).toBe("mis à jour");
    expect(calls).toEqual(["get", "insert", "get", "patch"]);
    expect(store.size).toBe(1);
    expect((store.get(calendarEventId(row.id)) as { summary: string }).summary).toMatch(/^\[CONFIRMÉ\]/);
  });

  it("deletes the entry one week after a cancellation, only if the request is still cancelled", async () => {
    const store = new Map<string, Record<string, unknown>>([[calendarEventId(row.id), { id: calendarEventId(row.id) }]]);
    const c: CalendarCalls = {
      async get(_cal, id) { return store.get(id) ?? null; },
      async insert() { return {}; }, async patch() { return {}; },
      async remove(_cal, id) { store.delete(id); },
    };
    expect((await cleanupCalendarEvent({ ...row, status: "reservee" }, s, c)).action).toMatch(/rien à faire/);
    expect(store.size).toBe(1);
    expect((await cleanupCalendarEvent({ ...row, status: "annulee" }, s, c)).action).toMatch(/supprimé/);
    expect(store.size).toBe(0);
    expect((await cleanupCalendarEvent({ ...row, status: "annulee" }, s, c)).action).toBe("déjà supprimé");
  });

  it("shows the confirmation level in the title: en attente, réservé, confirmé, annulé", () => {
    expect(calendarEvent({ ...row, status: "reservee" }, s).summary).toMatch(/^\[RÉSERVÉ\]/);
    expect(calendarEvent({ ...row, status: "annulee" }, s).summary).toMatch(/^\[ANNULÉ\]/);
  });

  it("refuses to run without CALENDAR_ID", async () => {
    await expect(syncCalendarEvent(row, { ...s, calendarId: "" }, {} as CalendarCalls)).rejects.toThrow("CALENDAR_ID");
  });
});

describe("calendar access", () => {
  it("acts as the Workspace user when CALENDAR_AS_USER is set (delegation)", async () => {
    const google = await import("../src/google.js");
    const { calendarCalls } = await import("../src/groupJobs.js");
    const { vi } = await import("vitest");
    const ws = vi.spyOn(google, "workspaceToken").mockResolvedValue("tok");
    const app = vi.spyOn(google, "appToken").mockResolvedValue("tok");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));
    await calendarCalls({ CALENDAR_AS_USER: "jfstrayer@lesoiseaux.ca" }).get("cal", "grp1");
    expect(ws).toHaveBeenCalledWith("jfstrayer@lesoiseaux.ca", ["https://www.googleapis.com/auth/calendar.events"]);
    expect(app).not.toHaveBeenCalled();
    await calendarCalls({}).get("cal", "grp1");
    expect(app).toHaveBeenCalled();
    fetchMock.mockRestore(); ws.mockRestore(); app.mockRestore();
  });
});
