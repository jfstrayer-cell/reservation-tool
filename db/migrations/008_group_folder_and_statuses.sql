-- 008 — Group folder in Drive and confirmation levels (JF, 23 Dec. 2026).
-- Statuses: demande → reservee (date retenue, offre approuvée) → confirmee (frais de location payés) → annulee.
-- « traitee » (offre envoyée) becomes « reservee ». One week after a cancellation, the calendar entry is deleted
-- (the Registre line and the Drive folder are kept).
-- The old constraint is dropped first: it does not allow « reservee » (fix of 23 Dec. 2026).
ALTER TABLE group_request DROP CONSTRAINT group_request_status_check;
UPDATE group_request SET status = 'reservee' WHERE status = 'traitee';
ALTER TABLE group_request ADD CONSTRAINT group_request_status_check
  CHECK (status IN ('demande', 'reservee', 'confirmee', 'annulee', 'archivee'));

ALTER TABLE group_request ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE group_request ADD COLUMN IF NOT EXISTS drive_folder_id text;

ALTER TABLE group_request_job DROP CONSTRAINT group_request_job_kind_check;
ALTER TABLE group_request_job ADD CONSTRAINT group_request_job_kind_check
  CHECK (kind IN ('email_notify', 'registre', 'drive_folder', 'calendar_event', 'calendar_cleanup'));
