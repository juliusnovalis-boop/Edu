-- =====================================================================
-- EduSync Pro — Migration 0004 : modèle multi-établissements
-- Idempotent. Aucune donnée supprimée.
-- Cible exclusivement le schéma courant (`search_path` : `public` en DEMO,
-- `prod` en PRODUCTION) afin qu'une migration PRODUCTION ne puisse jamais
-- modifier d'objet dans `public`.
--
-- Objet :
--   • Index unique sur teacher_establishment_assignments (teacher_id, establishment_id)
--     → un même enseignant ne peut pas être affecté deux fois au même établissement,
--       mais PEUT être affecté à plusieurs établissements.
--   • Contrainte d'unicité teacher + classe + matière : NULLS NOT DISTINCT (PG 15+)
--     pour interdire aussi les doublons sans matière (subject_id NULL).
-- =====================================================================

CREATE UNIQUE INDEX IF NOT EXISTS "teacher_establishment_assignments_unique"
  ON "teacher_establishment_assignments" ("teacher_id", "establishment_id");

-- Réplique dans l'ancien schéma de quarantaine `demo` uniquement lors d'une
-- migration DEMO sur `public` et si la table y existe réellement.
DO $$
BEGIN
  IF current_schema() = 'public'
     AND to_regclass('demo.teacher_establishment_assignments') IS NOT NULL THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS "teacher_establishment_assignments_unique"
      ON "demo"."teacher_establishment_assignments" ("teacher_id", "establishment_id")';
  END IF;
END $$;

-- Contrainte d'unicité teacher + classe + matière : NULLS NOT DISTINCT (PG 15+)
-- dans le schéma courant uniquement (ne modifie jamais un autre schéma).
DO $$
BEGIN
  IF current_schema() IS NULL THEN
    RAISE EXCEPTION 'Migration 0004 : aucun schéma courant sélectionné (search_path invalide).'
      USING ERRCODE = '3F000';
  END IF;
  EXECUTE format('DROP INDEX IF EXISTS %I.%I', current_schema(), 'teacher_class_assignments_unique');
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "teacher_class_assignments_unique"
  ON "teacher_class_assignments" ("teacher_id", "class_id", "subject_id") NULLS NOT DISTINCT;
