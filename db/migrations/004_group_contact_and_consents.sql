-- 004 — Group form, JF 17 Dec. 2026: no drinks question on the public form, contact preferences,
-- and separate consents (request + client file, promo emails, promo SMS), each with its timestamp.
ALTER TABLE group_request ALTER COLUMN drinks DROP NOT NULL;

ALTER TABLE group_request
  ADD COLUMN contact_prefs  text[] NOT NULL DEFAULT '{courriel}',   -- courriel, sms, telephone
  ADD COLUMN call_time      text CHECK (call_time IN ('matin', 'midi', 'apres_midi', 'soir')),
  ADD COLUMN promo_email    boolean NOT NULL DEFAULT false,
  ADD COLUMN promo_sms      boolean NOT NULL DEFAULT false,
  ADD COLUMN consent_at     timestamptz;

UPDATE group_request SET consent_at = created_at WHERE consent AND consent_at IS NULL;
