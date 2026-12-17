// Runs a group request's follow-up actions (email, later Drive and calendar) right after it is saved,
// without ever making the guest wait more than a few seconds or see an error: anything not finished
// stays in the queue and is retried by the next run (staff screen, or Cloud Scheduler on /api/jobs/run).
import pg from "pg";
import { runGroupJobs } from "../groupJobs.js";

export async function followUpNow(pool: pg.Pool, zone: string, groupRequestId?: string, timeoutMs = 8000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      runGroupJobs(pool, zone, groupRequestId),
      new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
    ]);
  } catch (e) {
    console.error("Suivi de la demande de groupe reporté", e);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
