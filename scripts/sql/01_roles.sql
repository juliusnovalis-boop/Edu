-- ═══════════════════════════════════════════════════════════════════
--  01_roles.sql — Rôles PostgreSQL EduGabon (phase 1D.3)
--
--  À EXÉCUTER EN TANT QUE postgres (ou tout rôle avec CREATEROLE),
--  SUR app_db, APRÈS SAUVEGARDE (scripts/db-backup.sh).
--
--  NON EXÉCUTÉ EN PHASE 1D.3 (interdiction : aucun rôle créé dans app_db).
--
--  Rôles :
--    edugabon_demo_owner     NOLOGIN  propriétaire de l'espace DEMO (public)
--    edugabon_prod_owner     NOLOGIN  propriétaire de l'espace PRODUCTION (prod)
--    edugabon_demo_migrator  LOGIN    migrations DEMO  (SET ROLE owner)
--    edugabon_prod_migrator  LOGIN    migrations PROD  (SET ROLE owner)
--    edugabon_demo_app       LOGIN    application DEMO  — AUCUN CREATE
--    edugabon_prod_app       LOGIN    application PROD  — AUCUN CREATE
--
--  postgres reste le compte d'administration technique : il n'est JAMAIS
--  utilisé par l'application et n'est membre d'aucun rôle applicatif.
--  Idempotent : chaque rôle n'est créé que s'il n'existe pas.
-- ═══════════════════════════════════════════════════════════════════

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_owner') THEN
    CREATE ROLE edugabon_demo_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_prod_owner') THEN
    CREATE ROLE edugabon_prod_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_migrator') THEN
    CREATE ROLE edugabon_demo_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_prod_migrator') THEN
    CREATE ROLE edugabon_prod_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_app') THEN
    CREATE ROLE edugabon_demo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_prod_app') THEN
    CREATE ROLE edugabon_prod_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

-- Schéma de l'espace PRODUCTION (l'espace DEMO réutilise le schéma `public`)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'prod') THEN
    CREATE SCHEMA prod AUTHORIZATION edugabon_prod_owner;
  END IF;
END $$;

-- search_path PAR DÉFAUT de chaque rôle (double sécurité avec la connexion)
ALTER ROLE edugabon_demo_app     SET search_path = public;
ALTER ROLE edugabon_prod_app     SET search_path = prod;
ALTER ROLE edugabon_demo_migrator SET search_path = public;
ALTER ROLE edugabon_prod_migrator SET search_path = prod;

-- Les migrateurs deviennent membres des propriétaires (droits limités à leur espace).
-- NOINHERIT : leurs droits ne s'appliquent QU'APRÈS `SET ROLE edugabon_*_owner`
-- explicitement — aucune opération DDL ne peut partir sans cette commande.
GRANT edugabon_demo_owner TO edugabon_demo_migrator;
GRANT edugabon_prod_owner TO edugabon_prod_migrator;

-- Permissions CONNECT sur la base, explicites
GRANT CONNECT ON DATABASE app_db TO edugabon_demo_app, edugabon_prod_app,
                                    edugabon_demo_migrator, edugabon_prod_migrator;

-- Vérifications (doivent toutes renvoyer false pour les rôles applicatifs)
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
FROM pg_roles WHERE rolname LIKE 'edugabon%' ORDER BY rolname;
