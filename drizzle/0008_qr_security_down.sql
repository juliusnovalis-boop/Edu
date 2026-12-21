-- Rollback de drizzle/0008_qr_security.sql
DROP INDEX IF EXISTS "attendance_qr_records_session_student_uniq";
DROP INDEX IF EXISTS "attendance_sessions_qr_token_uniq";
DROP INDEX IF EXISTS "qr_codes_linked_status_idx";
DROP INDEX IF EXISTS "qr_codes_token_uniq";

ALTER TABLE "attendance_sessions"
  DROP COLUMN IF EXISTS "created_by",
  DROP COLUMN IF EXISTS "closed_at",
  DROP COLUMN IF EXISTS "school_year";

ALTER TABLE "qr_codes"
  DROP COLUMN IF EXISTS "expires_at",
  DROP COLUMN IF EXISTS "revoked_at",
  DROP COLUMN IF EXISTS "school_year",
  DROP COLUMN IF EXISTS "status";
