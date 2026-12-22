-- Migration 0003 : lien élève <-> compte utilisateur (réconciliation annuaire)
-- Idempotent. Exige la présence de public.students (ne masque jamais son absence) ;
-- met aussi à jour l'ancien schéma optionnel "demo" uniquement si demo.students existe.
ALTER TABLE "public"."students" ADD COLUMN IF NOT EXISTS "user_id" text;

DO $$
BEGIN
  IF to_regclass('demo.students') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE "demo"."students" ADD COLUMN IF NOT EXISTS "user_id" text';
  END IF;
END $$;
