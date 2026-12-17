import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { runGroupJobs } from "../../../../src/groupJobs";
import { getPool, getRestaurant } from "../../../../src/server/context";
import { fail, json } from "../../../../src/server/http";

export const dynamic = "force-dynamic";

// Called every few minutes by Cloud Scheduler to retry follow-up actions that failed.
// Protected by the JOBS_TOKEN secret, sent in the X-Jobs-Token header.
export async function POST(req: NextRequest) {
  const expected = process.env.JOBS_TOKEN ?? "";
  const given = req.headers.get("x-jobs-token") ?? "";
  if (expected.length < 32 || given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected)))
    return fail(401, "unauthorized", "Jeton invalide");
  const r = await getRestaurant();
  return json({ ok: true, ...(await runGroupJobs(getPool(), r.config.restaurant.timeZone)) });
}
