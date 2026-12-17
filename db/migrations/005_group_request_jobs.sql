-- 005 — Follow-up actions after a group request (JF, 17 Dec. 2026).
-- The request itself is saved first (group_request). Each follow-up action (email to the team,
-- Drive folder, calendar event) is a row here, retried on its own: one failure never blocks the others,
-- and nothing is lost if Gmail, Drive or Calendar is down. After max_attempts failures, an alert goes to JF.
CREATE TABLE group_request_job (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_request_id uuid NOT NULL REFERENCES group_request(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('email_notify', 'drive_folder', 'calendar_event')),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  attempts         smallint NOT NULL DEFAULT 0,
  max_attempts     smallint NOT NULL DEFAULT 3,
  next_run_at      timestamptz NOT NULL DEFAULT now(),
  locked_until     timestamptz,
  last_error       text,
  result           jsonb,                      -- e.g. Gmail message id, Drive folder link
  alerted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_request_id, kind)
);
CREATE INDEX group_request_job_due ON group_request_job (next_run_at) WHERE status IN ('pending', 'running');
