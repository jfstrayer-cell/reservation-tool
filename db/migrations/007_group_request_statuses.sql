-- 007 — Group request statuses follow the Registre (JF, 17 Dec. 2026):
-- demande → traitee (offre envoyée) → confirmee → annulee. The calendar event follows the status.
ALTER TABLE group_request DROP CONSTRAINT group_request_status_check;
ALTER TABLE group_request ADD CONSTRAINT group_request_status_check
  CHECK (status IN ('demande', 'traitee', 'confirmee', 'annulee', 'archivee'));
