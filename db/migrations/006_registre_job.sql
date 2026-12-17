-- 006 — New follow-up action: line in the "Registre des groupes 552" (Google Sheets), its "Échanges" line,
-- and an entry in the "Journal des changements — Groupes 552" (JF, 17 Dec. 2026).
ALTER TABLE group_request_job DROP CONSTRAINT group_request_job_kind_check;
ALTER TABLE group_request_job ADD CONSTRAINT group_request_job_kind_check
  CHECK (kind IN ('email_notify', 'registre', 'drive_folder', 'calendar_event'));
