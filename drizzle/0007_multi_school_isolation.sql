-- =====================================================================
-- EduGabon — Migration 0007 : isolation multi-établissements (school_id)
-- UP (non destructif, idempotent, aucune donnée supprimée).
-- Rollback associé : drizzle/0007_multi_school_isolation_down.sql
-- =====================================================================

-- 1) Ajout de la colonne school_id (nullable pour transition sans perte)
ALTER TABLE "public"."classes"                   ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."subjects"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."teachers"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."students"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."grades"                    ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."attendance"                ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."payments"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."course_sessions"           ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."announcements"             ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."messages"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."assignments"               ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."events"                    ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."qr_codes"                  ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."digital_documents"         ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."attendance_sessions"       ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."attendance_qr_records"     ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."qr_scan_history"           ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."teacher_class_assignments" ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."parent_student_links"      ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."notifications"             ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."academic_years"            ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."audit_logs"                ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."user_roles"                ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."student_promotions"        ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."communication_receipts"    ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."automation_rules"          ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."automation_logs"           ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."analytics_snapshots"       ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."ai_conversations"          ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."ai_support_plans"          ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."ai_documents"              ADD COLUMN IF NOT EXISTS "school_id" text;
ALTER TABLE "public"."ai_access_logs"            ADD COLUMN IF NOT EXISTS "school_id" text;

-- 2) Backfill prudent et idempotent depuis les relations existantes (aucune ligne supprimée)

-- teachers ← app_users ou teacher_establishment_assignments
UPDATE "public"."teachers" t
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE t."school_id" IS NULL AND t."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."teachers" t
SET "school_id" = tea."establishment_id"
FROM (
  SELECT DISTINCT ON ("teacher_id") "teacher_id", "establishment_id"
  FROM "public"."teacher_establishment_assignments"
  WHERE "establishment_id" IS NOT NULL
  ORDER BY "teacher_id", "created_at" ASC
) tea
WHERE t."school_id" IS NULL AND t."id" = tea."teacher_id";

-- students ← app_users
UPDATE "public"."students" s
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE s."school_id" IS NULL AND s."user_id" = u."id" AND u."school_id" IS NOT NULL;

-- classes ← majorité/premier élève rattaché (si absent)
UPDATE "public"."classes" c
SET "school_id" = s."school_id"
FROM (
  SELECT DISTINCT ON ("class_id") "class_id", "school_id"
  FROM "public"."students"
  WHERE "class_id" IS NOT NULL AND "school_id" IS NOT NULL
  ORDER BY "class_id", "created_at" ASC
) s
WHERE c."school_id" IS NULL AND c."id" = s."class_id";

-- classes ← main_teacher_id
UPDATE "public"."classes" c
SET "school_id" = t."school_id"
FROM "public"."teachers" t
WHERE c."school_id" IS NULL AND c."main_teacher_id" = t."id" AND t."school_id" IS NOT NULL;

-- students ← classes (si élève sans user_id)
UPDATE "public"."students" s
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE s."school_id" IS NULL AND s."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- teacher_class_assignments ← classes ou teachers
UPDATE "public"."teacher_class_assignments" tca
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE tca."school_id" IS NULL AND tca."class_id" = c."id" AND c."school_id" IS NOT NULL;

UPDATE "public"."teacher_class_assignments" tca
SET "school_id" = t."school_id"
FROM "public"."teachers" t
WHERE tca."school_id" IS NULL AND tca."teacher_id" = t."id" AND t."school_id" IS NOT NULL;

-- grades ← students / classes
UPDATE "public"."grades" g
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE g."school_id" IS NULL AND g."student_id" = s."id" AND s."school_id" IS NOT NULL;

UPDATE "public"."grades" g
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE g."school_id" IS NULL AND g."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- attendance ← students / classes
UPDATE "public"."attendance" a
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE a."school_id" IS NULL AND a."student_id" = s."id" AND s."school_id" IS NOT NULL;

UPDATE "public"."attendance" a
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE a."school_id" IS NULL AND a."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- payments ← students
UPDATE "public"."payments" p
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE p."school_id" IS NULL AND p."student_id" = s."id" AND s."school_id" IS NOT NULL;

-- course_sessions ← classes / teachers
UPDATE "public"."course_sessions" cs
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE cs."school_id" IS NULL AND cs."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- assignments ← classes
UPDATE "public"."assignments" a
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE a."school_id" IS NULL AND a."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- digital_documents ← students / classes
UPDATE "public"."digital_documents" d
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE d."school_id" IS NULL AND d."student_id" = s."id" AND s."school_id" IS NOT NULL;

UPDATE "public"."digital_documents" d
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE d."school_id" IS NULL AND d."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- attendance_sessions ← classes
UPDATE "public"."attendance_sessions" s
SET "school_id" = c."school_id"
FROM "public"."classes" c
WHERE s."school_id" IS NULL AND s."class_id" = c."id" AND c."school_id" IS NOT NULL;

-- attendance_qr_records ← attendance_sessions / students
UPDATE "public"."attendance_qr_records" r
SET "school_id" = s."school_id"
FROM "public"."attendance_sessions" s
WHERE r."school_id" IS NULL AND r."session_id" = s."id" AND s."school_id" IS NOT NULL;

UPDATE "public"."attendance_qr_records" r
SET "school_id" = st."school_id"
FROM "public"."students" st
WHERE r."school_id" IS NULL AND r."student_id" = st."id" AND st."school_id" IS NOT NULL;

-- parent_student_links ← students
UPDATE "public"."parent_student_links" psl
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE psl."school_id" IS NULL AND psl."student_id" = s."id" AND s."school_id" IS NOT NULL;

-- student_promotions ← students
UPDATE "public"."student_promotions" sp
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE sp."school_id" IS NULL AND sp."student_id" = s."id" AND s."school_id" IS NOT NULL;

-- messages ← students / teachers / app_users (destinataire)
UPDATE "public"."messages" m
SET "school_id" = s."school_id"
FROM "public"."students" s
WHERE m."school_id" IS NULL AND m."recipient_type" = 'student' AND m."recipient_id" = s."id" AND s."school_id" IS NOT NULL;

UPDATE "public"."messages" m
SET "school_id" = t."school_id"
FROM "public"."teachers" t
WHERE m."school_id" IS NULL AND m."recipient_type" = 'teacher' AND m."recipient_id" = t."id" AND t."school_id" IS NOT NULL;

UPDATE "public"."messages" m
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE m."school_id" IS NULL AND m."recipient_id" = u."id" AND u."school_id" IS NOT NULL;

-- communication_receipts ← messages
UPDATE "public"."communication_receipts" cr
SET "school_id" = m."school_id"
FROM "public"."messages" m
WHERE cr."school_id" IS NULL AND cr."message_id" = m."id" AND m."school_id" IS NOT NULL;

-- notifications ← app_users
UPDATE "public"."notifications" n
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE n."school_id" IS NULL AND n."user_id" = u."id" AND u."school_id" IS NOT NULL;

-- user_roles / ai_* / automation_rules / audit_logs ← app_users
UPDATE "public"."user_roles" ur
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE ur."school_id" IS NULL AND ur."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."ai_conversations" ac
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE ac."school_id" IS NULL AND ac."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."ai_support_plans" sp
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE sp."school_id" IS NULL AND sp."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."ai_documents" ad
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE ad."school_id" IS NULL AND ad."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."ai_access_logs" al
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE al."school_id" IS NULL AND al."user_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."automation_rules" ar
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE ar."school_id" IS NULL AND ar."created_by" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."audit_logs" al
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE al."school_id" IS NULL AND al."actor_id" = u."id" AND u."school_id" IS NOT NULL;

UPDATE "public"."academic_years" ay
SET "school_id" = u."school_id"
FROM "public"."app_users" u
WHERE ay."school_id" IS NULL AND ay."created_by" = u."id" AND u."school_id" IS NOT NULL;

-- Si l'instance ne contient qu'un seul établissement, rattacher les lignes métier
-- orphelines restantes (subjects, academic_years, document_templates, document_categories, etc.)
-- uniquement si STRICTEMENT 1 établissement existe.
DO $$
DECLARE
  est_count integer;
  single_est text;
BEGIN
  SELECT count(*), min(id) INTO est_count, single_est FROM "public"."establishments";
  IF est_count = 1 AND single_est IS NOT NULL THEN
    UPDATE "public"."classes" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."subjects" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."teachers" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."students" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."grades" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."attendance" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."payments" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."academic_years" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."document_templates" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."document_categories" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."teacher_class_assignments" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."parent_student_links" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."messages" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."communication_receipts" SET "school_id" = single_est WHERE "school_id" IS NULL;
    UPDATE "public"."notifications" SET "school_id" = single_est WHERE "school_id" IS NULL;
  END IF;
END $$;

-- 3) Index sur school_id pour performance des filtres multi-établissements
CREATE INDEX IF NOT EXISTS "classes_school_idx"                   ON "public"."classes" ("school_id");
CREATE INDEX IF NOT EXISTS "subjects_school_idx"                  ON "public"."subjects" ("school_id");
CREATE INDEX IF NOT EXISTS "teachers_school_idx"                  ON "public"."teachers" ("school_id");
CREATE INDEX IF NOT EXISTS "students_school_idx"                  ON "public"."students" ("school_id");
CREATE INDEX IF NOT EXISTS "grades_school_idx"                    ON "public"."grades" ("school_id");
CREATE INDEX IF NOT EXISTS "attendance_school_idx"                ON "public"."attendance" ("school_id");
CREATE INDEX IF NOT EXISTS "payments_school_idx"                  ON "public"."payments" ("school_id");
CREATE INDEX IF NOT EXISTS "course_sessions_school_idx"           ON "public"."course_sessions" ("school_id");
CREATE INDEX IF NOT EXISTS "announcements_school_idx"             ON "public"."announcements" ("school_id");
CREATE INDEX IF NOT EXISTS "messages_school_idx"                  ON "public"."messages" ("school_id");
CREATE INDEX IF NOT EXISTS "assignments_school_idx"               ON "public"."assignments" ("school_id");
CREATE INDEX IF NOT EXISTS "events_school_idx"                    ON "public"."events" ("school_id");
CREATE INDEX IF NOT EXISTS "qr_codes_school_idx"                  ON "public"."qr_codes" ("school_id");
CREATE INDEX IF NOT EXISTS "digital_documents_school_idx"         ON "public"."digital_documents" ("school_id");
CREATE INDEX IF NOT EXISTS "attendance_sessions_school_idx"       ON "public"."attendance_sessions" ("school_id");
CREATE INDEX IF NOT EXISTS "attendance_qr_records_school_idx"     ON "public"."attendance_qr_records" ("school_id");
CREATE INDEX IF NOT EXISTS "qr_scan_history_school_idx"           ON "public"."qr_scan_history" ("school_id");
CREATE INDEX IF NOT EXISTS "teacher_class_assignments_school_idx" ON "public"."teacher_class_assignments" ("school_id");
CREATE INDEX IF NOT EXISTS "parent_student_links_school_idx"      ON "public"."parent_student_links" ("school_id");
CREATE INDEX IF NOT EXISTS "notifications_school_idx"             ON "public"."notifications" ("school_id");
CREATE INDEX IF NOT EXISTS "academic_years_school_idx"            ON "public"."academic_years" ("school_id");
CREATE INDEX IF NOT EXISTS "audit_logs_school_idx"                ON "public"."audit_logs" ("school_id");
CREATE INDEX IF NOT EXISTS "user_roles_school_idx"                ON "public"."user_roles" ("school_id");
CREATE INDEX IF NOT EXISTS "student_promotions_school_idx"        ON "public"."student_promotions" ("school_id");
CREATE INDEX IF NOT EXISTS "communication_receipts_school_idx"    ON "public"."communication_receipts" ("school_id");
CREATE INDEX IF NOT EXISTS "automation_rules_school_idx"          ON "public"."automation_rules" ("school_id");
CREATE INDEX IF NOT EXISTS "automation_logs_school_idx"           ON "public"."automation_logs" ("school_id");
CREATE INDEX IF NOT EXISTS "analytics_snapshots_school_idx"       ON "public"."analytics_snapshots" ("school_id");
CREATE INDEX IF NOT EXISTS "ai_conversations_school_idx"          ON "public"."ai_conversations" ("school_id");
CREATE INDEX IF NOT EXISTS "ai_support_plans_school_idx"          ON "public"."ai_support_plans" ("school_id");
CREATE INDEX IF NOT EXISTS "ai_documents_school_idx"              ON "public"."ai_documents" ("school_id");
CREATE INDEX IF NOT EXISTS "ai_access_logs_school_idx"            ON "public"."ai_access_logs" ("school_id");
CREATE INDEX IF NOT EXISTS "document_templates_school_idx"        ON "public"."document_templates" ("school_id");
CREATE INDEX IF NOT EXISTS "document_categories_school_idx"       ON "public"."document_categories" ("school_id");
CREATE INDEX IF NOT EXISTS "app_users_school_idx"                 ON "public"."app_users" ("school_id");
