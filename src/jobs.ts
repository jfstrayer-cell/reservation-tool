// Follow-up actions after a group request, run from a small queue in PostgreSQL (table group_request_job).
// Each job runs on its own: success → done; failure → retried later (1 min, then 5 min); after
// max_attempts failures → failed, and one alert is sent to JF. A job is locked while it runs so two
// instances never run it twice at the same time.

import pg from "pg";

export type JobKind = "email_notify" | "registre" | "drive_folder" | "calendar_event" | "calendar_cleanup";
// calendar_cleanup is never switched on by GROUP_JOBS: it is queued when a request is cancelled (7 days later).
export const JOB_KINDS: JobKind[] = ["email_notify", "registre", "drive_folder", "calendar_event"];

export interface Job {
  id: string;
  groupRequestId: string;
  kind: JobKind;
  attempts: number;
  maxAttempts: number;
}

export type JobHandler = (job: Job) => Promise<Record<string, unknown> | void>;
export type AlertFn = (job: Job, error: string) => Promise<void>;

/** Which follow-up actions are switched on (env GROUP_JOBS, e.g. "email_notify+registre"). Empty = none. */
export function enabledJobKinds(env = process.env.GROUP_JOBS): JobKind[] {
  return (env ?? "")
    .split(/[,+]/)
    .map((s) => s.trim())
    .filter((s): s is JobKind => (JOB_KINDS as string[]).includes(s));
}

/** Minutes to wait before the next attempt, after `attempts` failures. */
export function retryDelayMinutes(attempts: number): number {
  return [1, 5, 15, 60][Math.min(attempts - 1, 3)] ?? 60;
}

export async function enqueueJobs(db: pg.Pool | pg.PoolClient, groupRequestId: string, kinds: JobKind[]): Promise<void> {
  for (const kind of kinds)
    await db.query(
      "INSERT INTO group_request_job (group_request_id, kind) VALUES ($1, $2) ON CONFLICT (group_request_id, kind) DO NOTHING",
      [groupRequestId, kind],
    );
}

/** Claims due jobs (locking them for lockSeconds) so no other instance runs them meanwhile. */
async function claimDueJobs(pool: pg.Pool, limit: number, lockSeconds: number, onlyRequest?: string): Promise<Job[]> {
  const { rows } = await pool.query(
    `UPDATE group_request_job j SET status = 'running', locked_until = now() + make_interval(secs => $2), updated_at = now()
      WHERE j.id IN (
        SELECT id FROM group_request_job
         WHERE next_run_at <= now()
           AND (status = 'pending' OR (status = 'running' AND locked_until < now()))
           AND ($3::uuid IS NULL OR group_request_id = $3::uuid)
         ORDER BY next_run_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING id, group_request_id, kind, attempts, max_attempts`,
    [limit, lockSeconds, onlyRequest ?? null],
  );
  return rows.map((r) => ({ id: r.id, groupRequestId: r.group_request_id, kind: r.kind, attempts: r.attempts, maxAttempts: r.max_attempts }));
}

export interface RunSummary {
  done: number;
  retrying: number;
  failed: number;
}

/**
 * Runs the jobs that are due. Never throws because of a job: errors are recorded on the job.
 * `onlyRequest` limits the run to one request (used right after a guest sends the form).
 */
export async function runDueJobs(
  pool: pg.Pool,
  handlers: Partial<Record<JobKind, JobHandler>>,
  alert: AlertFn,
  opts: { limit?: number; lockSeconds?: number; onlyRequest?: string } = {},
): Promise<RunSummary> {
  const summary: RunSummary = { done: 0, retrying: 0, failed: 0 };
  const jobs = await claimDueJobs(pool, opts.limit ?? 10, opts.lockSeconds ?? 120, opts.onlyRequest);
  for (const job of jobs) {
    const handler = handlers[job.kind];
    try {
      if (!handler) throw new Error(`Aucune action configurée pour « ${job.kind} »`);
      const result = await handler(job);
      await pool.query(
        `UPDATE group_request_job SET status = 'done', attempts = attempts + 1, result = $2, last_error = NULL,
                locked_until = NULL, updated_at = now() WHERE id = $1`,
        [job.id, result ?? null],
      );
      summary.done++;
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 2000);
      const attempts = job.attempts + 1;
      if (attempts >= job.maxAttempts) {
        await pool.query(
          `UPDATE group_request_job SET status = 'failed', attempts = $2, last_error = $3, locked_until = NULL, updated_at = now() WHERE id = $1`,
          [job.id, attempts, message],
        );
        summary.failed++;
        try {
          await alert({ ...job, attempts }, message);
          await pool.query("UPDATE group_request_job SET alerted_at = now() WHERE id = $1", [job.id]);
        } catch (alertError) {
          // The alert itself failed (e.g. Gmail down): it stays visible in the logs and on the job row.
          console.error("ALERTE NON ENVOYÉE", job.kind, job.groupRequestId, message, alertError);
        }
      } else {
        await pool.query(
          `UPDATE group_request_job SET status = 'pending', attempts = $2, last_error = $3, locked_until = NULL,
                  next_run_at = now() + make_interval(mins => $4), updated_at = now() WHERE id = $1`,
          [job.id, attempts, message, retryDelayMinutes(attempts)],
        );
        summary.retrying++;
      }
    }
  }
  return summary;
}

/** Puts a failed job back in the queue (e.g. after fixing an access problem). */
export async function retryJob(pool: pg.Pool, jobId: string): Promise<void> {
  await pool.query(
    `UPDATE group_request_job SET status = 'pending', attempts = 0, next_run_at = now(), alerted_at = NULL, updated_at = now()
      WHERE id = $1 AND status = 'failed'`,
    [jobId],
  );
}
