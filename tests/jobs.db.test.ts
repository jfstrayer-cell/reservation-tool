// Queue tests: need PostgreSQL in DATABASE_URL (skipped otherwise).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import pg from "pg";
import { RestaurantConfig } from "../src/config.js";
import { createPool, migrate, seedRestaurant } from "../src/db.js";
import { createGroupRequest, markGroupRequest, validateGroupRequest } from "../src/groups.js";
import { enabledJobKinds, runDueJobs } from "../src/jobs.js";
import { groupJobAlert, groupJobHandlers, notifySettings } from "../src/groupJobs.js";
import type { Mail } from "../src/google.js";

const url = process.env.DATABASE_URL;
const config: RestaurantConfig = JSON.parse(fs.readFileSync("config/les-oiseaux.json", "utf8"));
const form = {
  eventDate: "2027-03-12", guestsMin: 20, eventFormat: "souper", contactName: "Camille Roy", email: "camille@exemple.ca",
  consent: true, contactPrefs: ["courriel"],
};

describe.skipIf(!url)("follow-up queue", () => {
  let pool: pg.Pool;
  let restaurantId: string;
  const settings = notifySettings({ GROUP_NOTIFY_TO: "jfstrayer@lesoiseaux.ca" });

  beforeAll(async () => {
    pool = createPool(url, 5);
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(pool);
    restaurantId = await seedRestaurant(pool, "les-oiseaux", config);
  });
  afterAll(async () => { await pool?.end(); });

  async function newRequest() {
    const v = validateGroupRequest(form, { today: "2027-01-10", zone: "America/Toronto" }).value!;
    return createGroupRequest(pool, restaurantId, v, "formulaire web", ["email_notify"]);
  }
  const job = async (requestId: string) =>
    (await pool.query("SELECT * FROM group_request_job WHERE group_request_id = $1", [requestId])).rows[0];
  const makeDue = (requestId: string) => pool.query("UPDATE group_request_job SET next_run_at = now() WHERE group_request_id = $1", [requestId]);

  it("only the actions listed in GROUP_JOBS are switched on", () => {
    expect(enabledJobKinds(undefined)).toEqual([]);
    expect(enabledJobKinds("email_notify, nope")).toEqual(["email_notify"]);
    expect(enabledJobKinds("email_notify+registre")).toEqual(["email_notify", "registre"]);
  });

  it("saves the job with the request, then sends the email once", async () => {
    const req = await newRequest();
    expect((await job(req.id)).status).toBe("pending");
    const sent: Mail[] = [];
    const send = async (m: Mail) => { sent.push(m); return "gmail-123"; };
    const res = await runDueJobs(pool, groupJobHandlers(pool, settings, send), groupJobAlert(pool, settings, send), { onlyRequest: req.id });
    expect(res).toEqual({ done: 1, retrying: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(["jfstrayer@lesoiseaux.ca"]);
    expect(sent[0].attachments?.[0].contentType).toBe("application/pdf");
    const j = await job(req.id);
    expect(j.status).toBe("done");
    expect(j.result.gmailMessageId).toBe("gmail-123");
    // Running again does not send twice.
    await runDueJobs(pool, groupJobHandlers(pool, settings, send), groupJobAlert(pool, settings, send), { onlyRequest: req.id });
    expect(sent).toHaveLength(1);
  });

  it("a failure is retried later, then succeeds", async () => {
    const req = await newRequest();
    let calls = 0;
    const flaky = async () => { calls++; if (calls === 1) throw new Error("Gmail indisponible"); return "gmail-ok"; };
    const alert = vi.fn();
    let res = await runDueJobs(pool, groupJobHandlers(pool, settings, flaky), alert, { onlyRequest: req.id });
    expect(res.retrying).toBe(1);
    let j = await job(req.id);
    expect(j).toMatchObject({ status: "pending", attempts: 1, last_error: "Gmail indisponible" });
    expect(new Date(j.next_run_at).getTime()).toBeGreaterThan(Date.now());
    // Not due yet: nothing happens.
    res = await runDueJobs(pool, groupJobHandlers(pool, settings, flaky), alert, { onlyRequest: req.id });
    expect(res).toEqual({ done: 0, retrying: 0, failed: 0 });
    await makeDue(req.id);
    res = await runDueJobs(pool, groupJobHandlers(pool, settings, flaky), alert, { onlyRequest: req.id });
    expect(res.done).toBe(1);
    j = await job(req.id);
    expect(j).toMatchObject({ status: "done", attempts: 2, last_error: null });
    expect(alert).not.toHaveBeenCalled();
  });

  it("after 3 failures: failed, and one alert to JF", async () => {
    const req = await newRequest();
    const broken = async () => { throw new Error("Délégation refusée"); };
    const alerts: Mail[] = [];
    const alertSend = async (m: Mail) => { alerts.push(m); return "alert-1"; };
    for (let i = 0; i < 3; i++) {
      await makeDue(req.id);
      await runDueJobs(pool, groupJobHandlers(pool, settings, broken), groupJobAlert(pool, settings, alertSend), { onlyRequest: req.id });
    }
    const j = await job(req.id);
    expect(j).toMatchObject({ status: "failed", attempts: 3, last_error: "Délégation refusée" });
    expect(j.alerted_at).not.toBeNull();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].to).toEqual(["jfstrayer@lesoiseaux.ca"]);
    expect(alerts[0].subject).toContain("ALERTE");
    // Failed jobs are not retried by later runs.
    await makeDue(req.id);
    const res = await runDueJobs(pool, groupJobHandlers(pool, settings, broken), groupJobAlert(pool, settings, alertSend), { onlyRequest: req.id });
    expect(res).toEqual({ done: 0, retrying: 0, failed: 0 });
  });

  it("one action failing does not stop another", async () => {
    const v = validateGroupRequest(form, { today: "2027-01-10", zone: "America/Toronto" }).value!;
    const req = await createGroupRequest(pool, restaurantId, v, "formulaire web", ["email_notify", "drive_folder"]);
    const res = await runDueJobs(pool, { email_notify: async () => ({ ok: 1 }), drive_folder: async () => { throw new Error("Drive en panne"); } },
      vi.fn(), { onlyRequest: req.id });
    expect(res).toEqual({ done: 1, retrying: 1, failed: 0 });
  });

  it("a status change puts the calendar job back in the queue so the event follows", async () => {
    const v = validateGroupRequest(form, { today: "2027-01-10", zone: "America/Toronto" }).value!;
    const req = await createGroupRequest(pool, restaurantId, v, "formulaire web", ["calendar_event"]);
    const seen: string[] = [];
    const handlers = { calendar_event: async () => { const s = (await pool.query("SELECT status FROM group_request WHERE id = $1", [req.id])).rows[0].status; seen.push(s); return { s }; } };
    await runDueJobs(pool, handlers, vi.fn(), { onlyRequest: req.id });
    await markGroupRequest(pool, restaurantId, req.id, "confirmee", "test");
    expect((await job(req.id)).status).toBe("pending");
    await runDueJobs(pool, handlers, vi.fn(), { onlyRequest: req.id });
    expect(seen).toEqual(["demande", "confirmee"]);
    const row = (await pool.query("SELECT status, handled_at FROM group_request WHERE id = $1", [req.id])).rows[0];
    expect(row.status).toBe("confirmee");
    expect(row.handled_at).not.toBeNull();
  });
});
