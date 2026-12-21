-- Phase 3B : Cycle de vie sécurisé des QR Codes et des séances de présence QR
-- Reversible via drizzle/0008_qr_security_down.sql
-- Non-destructif : ajoute uniquement des colonnes nullables/défaut et des index uniques partiels.

ALTER TABLE "qr_codes"
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "school_year" text,
  ADD COLUMN IF NOT EXISTS "revoked_at" text,
  ADD COLUMN IF NOT EXISTS "expires_at" text;

UPDATE "qr_codes" SET "status" = 'active' WHERE "status" IS NULL;

ALTER TABLE "attendance_sessions"
  ADD COLUMN IF NOT EXISTS "school_year" text,
  ADD COLUMN IF NOT EXISTS "closed_at" text,
  ADD COLUMN IF NOT EXISTS "created_by" text;

CREATE UNIQUE INDEX IF NOT EXISTS "qr_codes_token_uniq"
  ON "qr_codes" ("token")
  WHERE "token" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "qr_codes_linked_status_idx"
  ON "qr_codes" ("school_id", "type", "linked_id", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "attendance_sessions_qr_token_uniq"
  ON "attendance_sessions" ("qr_token")
  WHERE "qr_token" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "attendance_qr_records_session_student_uniq"
  ON "attendance_qr_records" ("session_id", "student_id")
  WHERE "session_id" IS NOT NULL AND "student_id" IS NOT NULL;
