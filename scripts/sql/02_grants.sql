-- ═══════════════════════════════════════════════════════════════════
--  02_grants.sql — Droits des rôles applicatifs (phase 1D.3)
--
--  NON EXÉCUTÉ EN PHASE 1D.3.  À exécuter APRÈS 01_roles.sql et
--  APRÈS avoir transféré les propriétés (04_transfer_ownership.sql).
--
--  Règle : AUCUN privilège CREATE pour les applications.
--  Droits minimaux : USAGE sur son schéma, DML sur ses tables,
--  USAGE+SELECT sur ses séquences, EXECUTE sur ses fonctions.
--  Aucun accès croisé entre les deux espaces.
-- ═══════════════════════════════════════════════════════════════════

-- ── Espace DEMO (schéma public) ─────────────────────────────────────
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO edugabon_demo_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO edugabon_demo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO edugabon_demo_app;
-- EXECUTE : stratégie MINIMALE — uniquement les fonctions explicitement
-- listées (allowlist). Aucune fonction n'existe aujourd'hui (0 dans
-- pg_proc) : la liste est vide, donc AUCUN droit EXECUTE n'est accordé.
-- Pour chaque fonction future, ajouter son nom ici AVANT de l'exécuter.
DO $$
DECLARE fn text;
  ALLOWLIST text[] := ARRAY[]::text[];   -- ex. ARRAY['fn_bulletin_calc']
BEGIN
  FOREACH fn IN ARRAY ALLOWLIST LOOP
    IF to_regprocedure(format('public.%I()', fn)) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I() TO edugabon_demo_app', fn);
    END IF;
  END LOOP;
END $$;

-- ── Espace PRODUCTION (schéma prod) ─────────────────────────────────
REVOKE ALL ON SCHEMA prod FROM PUBLIC;
GRANT USAGE ON SCHEMA prod TO edugabon_prod_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA prod TO edugabon_prod_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA prod TO edugabon_prod_app;
DO $$
DECLARE fn text;
  ALLOWLIST text[] := ARRAY[]::text[];   -- ex. ARRAY['fn_bulletin_calc']
BEGIN
  FOREACH fn IN ARRAY ALLOWLIST LOOP
    IF to_regprocedure(format('prod.%I()', fn)) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION prod.%I() TO edugabon_prod_app', fn);
    END IF;
  END LOOP;
END $$;

-- ── Espace de QUARANTAINE (ancien schéma demo) : AUCUN ACCÈS ────────
-- Garde IF EXISTS : le schéma de quarantaine peut être absent (base neuve).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'demo') THEN
    REVOKE ALL ON SCHEMA demo FROM PUBLIC;
    REVOKE ALL ON SCHEMA demo FROM edugabon_demo_app;
    REVOKE ALL ON SCHEMA demo FROM edugabon_prod_app;
  END IF;
END $$;

-- ── Aucun rôle applicatif propriétaire ni superuser ──────────────────
REVOKE ALL ON DATABASE app_db FROM edugabon_demo_app, edugabon_prod_app;
GRANT  CONNECT ON DATABASE app_db TO edugabon_demo_app, edugabon_prod_app;

-- Vérifications attendues : toutes à `f`
SELECT r.rolname,
       has_schema_privilege('edugabon_demo_app', 'prod',  'USAGE') AS demo_peut_voir_prod,
       has_schema_privilege('edugabon_prod_app', 'public', 'USAGE') AS prod_peut_voir_demo,
       has_schema_privilege('edugabon_demo_app', 'public','CREATE') AS demo_peut_creer,
       has_schema_privilege('edugabon_prod_app', 'prod',  'CREATE') AS prod_peut_creer
FROM pg_roles r WHERE r.rolname IN ('edugabon_demo_app','edugabon_prod_app');
