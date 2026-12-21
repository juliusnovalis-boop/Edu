-- =====================================================================
-- EduGabon — Migration 0007 DOWN (Rollback réversible)
-- Retire uniquement les index et colonnes school_id ajoutés par 0007.
-- Aucune ligne existante ni aucune colonne antérieure n'est supprimée.
-- =====================================================================

DROP INDEX IF EXISTS "public"."classes_school_idx";
DROP INDEX IF EXISTS "public"."subjects_school_idx";
DROP INDEX IF EXISTS "public"."teachers_school_idx";
DROP INDEX IF EXISTS "public"."students_school_idx";
DROP INDEX IF EXISTS "public"."grades_school_idx";
DROP INDEX IF EXISTS "public"."attendance_school_idx";
DROP INDEX IF EXISTS "public"."payments_school_idx";
DROP INDEX IF EXISTS "public"."course_sessions_school_idx";
DROP INDEX IF EXISTS "public"."announcements_school_idx";
DROP INDEX IF EXISTS "public"."messages_school_idx";
DROP INDEX IF EXISTS "public"."assignments_school_idx";
DROP INDEX IF EXISTS "public"."events_school_idx";
DROP INDEX IF EXISTS "public"."qr_codes_school_idx";
DROP INDEX IF EXISTS "public"."digital_documents_school_idx";
DROP INDEX IF EXISTS "public"."attendance_sessions_school_idx";
DROP INDEX IF EXISTS "public"."attendance_qr_records_school_idx";
DROP INDEX IF EXISTS "public"."qr_scan_history_school_idx";
DROP INDEX IF EXISTS "public"."teacher_class_assignments_school_idx";
DROP INDEX IF EXISTS "public"."parent_student_links_school_idx";
DROP INDEX IF EXISTS "public"."notifications_school_idx";
DROP INDEX IF EXISTS "public"."academic_years_school_idx";
DROP INDEX IF EXISTS "public"."audit_logs_school_idx";
DROP INDEX IF EXISTS "public"."user_roles_school_idx";
DROP INDEX IF EXISTS "public"."student_promotions_school_idx";
DROP INDEX IF EXISTS "public"."communication_receipts_school_idx";
DROP INDEX IF EXISTS "public"."automation_rules_school_idx";
DROP INDEX IF EXISTS "public"."automation_logs_school_idx";
DROP INDEX IF EXISTS "public"."analytics_snapshots_school_idx";
DROP INDEX IF EXISTS "public"."ai_conversations_school_idx";
DROP INDEX IF EXISTS "public"."ai_support_plans_school_idx";
DROP INDEX IF EXISTS "public"."ai_documents_school_idx";
DROP INDEX IF EXISTS "public"."ai_access_logs_school_idx";
DROP INDEX IF EXISTS "public"."document_templates_school_idx";
DROP INDEX IF EXISTS "public"."document_categories_school_idx";
DROP INDEX IF EXISTS "public"."app_users_school_idx";

ALTER TABLE "public"."classes"                   DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."subjects"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."teachers"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."students"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."grades"                    DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."attendance"                DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."payments"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."course_sessions"           DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."announcements"             DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."messages"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."assignments"               DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."events"                    DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."qr_codes"                  DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."digital_documents"         DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."attendance_sessions"       DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."attendance_qr_records"     DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."qr_scan_history"           DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."teacher_class_assignments" DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."parent_student_links"      DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."notifications"             DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."academic_years"            DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."audit_logs"                DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."user_roles"                DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."student_promotions"        DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."communication_receipts"    DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."automation_rules"          DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."automation_logs"           DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."analytics_snapshots"       DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."ai_conversations"          DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."ai_support_plans"          DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."ai_documents"              DROP COLUMN IF EXISTS "school_id";
ALTER TABLE "public"."ai_access_logs"            DROP COLUMN IF EXISTS "school_id";
