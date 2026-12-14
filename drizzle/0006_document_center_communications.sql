-- =====================================================================
-- EduGabon — Migration 0006 : centre documentaire, promotions,
--              accusés de réception
-- Sécuritaire : uniquement des AJOUTS (colonnes nullables / tables
-- neuves). Aucune suppression, aucune donnée existante modifiée.
-- =====================================================================

ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "category_id" text;
ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1;
ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "archived" boolean DEFAULT false;
ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "confidential" boolean DEFAULT false;
ALTER TABLE "document_templates" ADD COLUMN IF NOT EXISTS "updated_at" text;

CREATE TABLE IF NOT EXISTS "document_categories" (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "code" text,
  "description" text,
  "school_id" text,
  "created_at" text
);

CREATE TABLE IF NOT EXISTS "document_template_versions" (
  "id" text PRIMARY KEY,
  "template_id" text NOT NULL,
  "version" integer NOT NULL,
  "name" text,
  "description" text,
  "file_name" text,
  "file_type" text,
  "file_data" text,
  "content" text,
  "note" text,
  "created_by" text,
  "created_at" text
);
CREATE INDEX IF NOT EXISTS "doc_versions_template_idx"
  ON "document_template_versions" ("template_id", "version");

CREATE TABLE IF NOT EXISTS "student_promotions" (
  "id" text PRIMARY KEY,
  "student_id" text NOT NULL,
  "from_class_id" text,
  "to_class_id" text,
  "status" text NOT NULL,
  "school_year" text,
  "previous_school_year" text,
  "note" text,
  "created_by" text,
  "created_at" text,
  "undone_at" text
);
CREATE INDEX IF NOT EXISTS "promotions_student_idx" ON "student_promotions" ("student_id");
CREATE INDEX IF NOT EXISTS "promotions_created_idx" ON "student_promotions" ("created_at");

CREATE TABLE IF NOT EXISTS "communication_receipts" (
  "id" text PRIMARY KEY,
  "message_id" text NOT NULL,
  "user_id" text NOT NULL,
  "delivered_at" text,
  "read_at" text
);
CREATE UNIQUE INDEX IF NOT EXISTS "receipts_unique"
  ON "communication_receipts" ("message_id", "user_id");

-- 0006 bis : lot de promotion (aperçu → validation → annulation)
ALTER TABLE "student_promotions" ADD COLUMN IF NOT EXISTS "batch_id" text;
