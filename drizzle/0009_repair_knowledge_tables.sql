-- =====================================================================
-- EduGabon — Migration corrective 0009 : réparation des tables Knowledge
-- =====================================================================
-- Contexte :
--   Historiquement, `drizzle/0002_knowledge_resources.sql` était aplati
--   sur une seule ligne commençant par `--`, ce qui le transformait en
--   commentaire SQL intégral (exit 0 sans créer aucune table).
--   Une base existante ayant pu enregistrer `0002` dans un journal externe
--   peut donc être dépourvue de `knowledge_resources` / `knowledge_history`.
--
-- Garanties :
--   • Ne modifie AUCUNE table de suivi/journal de migrations.
--   • Échoue explicitement si `current_schema()` est NULL (3F000) ou si
--     les tables fondamentales `app_users` / `establishments` manquent (42P01).
--   • Strictly idempotent (CREATE TABLE/INDEX IF NOT EXISTS).
--   • Cible exclusivement le schéma courant (`search_path` : `public` en
--     DEMO, `prod` en PRODUCTION). Aucune référence au schéma `demo`.
--   • Ne crée aucune donnée fictive et ne supprime aucune donnée.
-- =====================================================================

DO $$
BEGIN
  IF current_schema() IS NULL THEN
    RAISE EXCEPTION 'Migration 0009 : aucun schéma courant sélectionné (search_path invalide).'
      USING ERRCODE = '3F000';
  END IF;
  IF to_regclass(format('%I.app_users', current_schema())) IS NULL THEN
    RAISE EXCEPTION 'Migration 0009 : table obligatoire %.app_users absente.', current_schema()
      USING ERRCODE = '42P01';
  END IF;
  IF to_regclass(format('%I.establishments', current_schema())) IS NULL THEN
    RAISE EXCEPTION 'Migration 0009 : table obligatoire %.establishments absente.', current_schema()
      USING ERRCODE = '42P01';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "knowledge_resources" (
  "id" text PRIMARY KEY,
  "title" text NOT NULL,
  "subtitle" text,
  "authors" text,
  "isbn" text,
  "publisher" text,
  "publication_year" integer,
  "edition" text,
  "subject" text,
  "level" text,
  "class_level" text,
  "language" text DEFAULT 'fr',
  "country" text,
  "region" text,
  "education_system" text,
  "curriculum" text,
  "description" text,
  "cover_url" text,
  "resource_type" text,
  "source_type" text,
  "source_name" text,
  "source_url" text,
  "external_id" text,
  "access_mode" text,
  "rights_status" text,
  "license" text,
  "file_url" text,
  "scope" text DEFAULT 'ESTABLISHMENT',
  "school_id" text,
  "status" text DEFAULT 'active',
  "created_by" text,
  "last_verified_at" text,
  "created_at" text,
  "updated_at" text
);

-- Assure aussi la présence des colonnes ajoutées entre versions (si la table existait déjà).
ALTER TABLE "knowledge_resources" ADD COLUMN IF NOT EXISTS "region" text;

CREATE INDEX IF NOT EXISTS "knowledge_resources_school_idx"
  ON "knowledge_resources" ("school_id");
CREATE INDEX IF NOT EXISTS "knowledge_resources_subject_idx"
  ON "knowledge_resources" ("subject");
CREATE INDEX IF NOT EXISTS "knowledge_resources_level_idx"
  ON "knowledge_resources" ("level");
CREATE INDEX IF NOT EXISTS "knowledge_resources_scope_idx"
  ON "knowledge_resources" ("scope");
CREATE INDEX IF NOT EXISTS "knowledge_resources_access_idx"
  ON "knowledge_resources" ("access_mode");
CREATE INDEX IF NOT EXISTS "knowledge_resources_rights_idx"
  ON "knowledge_resources" ("rights_status");
CREATE INDEX IF NOT EXISTS "knowledge_resources_status_idx"
  ON "knowledge_resources" ("status");

CREATE TABLE IF NOT EXISTS "knowledge_history" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "resource_id" text NOT NULL,
  "school_id" text,
  "action" text NOT NULL,
  "created_at" text NOT NULL
);

CREATE INDEX IF NOT EXISTS "knowledge_history_user_idx"
  ON "knowledge_history" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "knowledge_history_resource_idx"
  ON "knowledge_history" ("resource_id");
