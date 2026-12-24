-- ═══════════════════════════════════════════════════════════════════
--  demo_bootstrap_roles.sql — Rôles PostgreSQL isolés pour DEMO autonome
--
--  À exécuter EN TANT QUE rôle bootstrap (postgres) UNIQUEMENT sur une
--  base DEMO dédiée (ex. edugabon_demo), jamais sur app_db ni en prod.
--
--  Variables transmises par l'environnement (aucun mot de passe en dur,
--  aucune exposition en argument de ligne de commande) :
--    DEMO_DB_NAME
--    DEMO_DB_MIGRATOR_PASSWORD
--    DEMO_DB_APP_PASSWORD
--
--  Rôles créés (séparation stricte des privilèges) :
--    edugabon_demo_owner     NOLOGIN  propriétaire schéma `public` et DDL
--    edugabon_demo_migrator  LOGIN    NOINHERIT, migrations via SET ROLE owner
--    edugabon_demo_app       LOGIN    DML uniquement (AUCUN CREATE / DDL)
-- ═══════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on
\set QUIET on
\getenv demo_db DEMO_DB_NAME
\getenv demo_migrator_pw DEMO_DB_MIGRATOR_PASSWORD
\getenv demo_app_pw DEMO_DB_APP_PASSWORD

\o /dev/null
SELECT set_config('edugabon.demo_db', :'demo_db', false),
       set_config('edugabon.migrator_pw', :'demo_migrator_pw', false),
       set_config('edugabon.app_pw', :'demo_app_pw', false);
\o

DO $$
DECLARE
  v_db text := current_setting('edugabon.demo_db', true);
  v_mig_pw text := current_setting('edugabon.migrator_pw', true);
  v_app_pw text := current_setting('edugabon.app_pw', true);
  r record;
BEGIN
  -- 1. Garde-fous SQL fail-closed avant toute création de rôle
  IF v_db IS NULL OR v_db = '' THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : DEMO_DB_NAME vide.';
  END IF;
  IF current_database() <> v_db THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : base connectée (%) != DEMO_DB_NAME (%)', current_database(), v_db;
  END IF;
  IF lower(v_db) IN ('postgres', 'template0', 'template1', 'app_db', 'defaultdb', 'neondb', 'main')
     OR lower(v_db) LIKE '%prod%'
     OR lower(v_db) LIKE '%_test'
     OR v_db !~ '^[a-z][a-z0-9_]*_demo$' THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : nom de base non conforme pour DEMO (%)', v_db;
  END IF;
  IF current_schema() <> 'public' THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : schéma effectif (%) != public', current_schema();
  END IF;
  IF v_mig_pw IS NULL OR length(v_mig_pw) < 12 THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : DEMO_DB_MIGRATOR_PASSWORD absent ou trop court (< 12 caractères).';
  END IF;
  IF v_app_pw IS NULL OR length(v_app_pw) < 12 THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : DEMO_DB_APP_PASSWORD absent ou trop court (< 12 caractères).';
  END IF;
  IF v_mig_pw = v_app_pw THEN
    RAISE EXCEPTION 'REFUS SÉCURITÉ : les mots de passe migrator et app doivent être distincts.';
  END IF;

  -- 2. Rôles dédiés (idempotent + durcissement systématique des attributs)
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_owner') THEN
    CREATE ROLE edugabon_demo_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE edugabon_demo_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_migrator') THEN
    CREATE ROLE edugabon_demo_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE edugabon_demo_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('ALTER ROLE edugabon_demo_migrator PASSWORD %L', v_mig_pw);

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edugabon_demo_app') THEN
    CREATE ROLE edugabon_demo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE edugabon_demo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('ALTER ROLE edugabon_demo_app PASSWORD %L', v_app_pw);

  -- 3. Verrouillage du search_path par défaut
  EXECUTE 'ALTER ROLE edugabon_demo_owner SET search_path = public';
  EXECUTE 'ALTER ROLE edugabon_demo_migrator SET search_path = public';
  EXECUTE 'ALTER ROLE edugabon_demo_app SET search_path = public';

  -- 4. Appartenance NOINHERIT pour les migrations (nécessite SET ROLE explicite)
  GRANT edugabon_demo_owner TO edugabon_demo_migrator;
  IF pg_has_role('edugabon_demo_app', 'edugabon_demo_owner', 'MEMBER') THEN
    REVOKE edugabon_demo_owner FROM edugabon_demo_app;
  END IF;
  IF pg_has_role('edugabon_demo_app', 'edugabon_demo_migrator', 'MEMBER') THEN
    REVOKE edugabon_demo_migrator FROM edugabon_demo_app;
  END IF;

  -- 5. Révocation PUBLIC & privilèges de connexion explicites sur la base DEMO
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', v_db);
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM edugabon_demo_app', v_db);
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM edugabon_demo_migrator', v_db);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO edugabon_demo_migrator, edugabon_demo_app', v_db);

  -- 6. Propriété du schéma `public` et des objets existants → edugabon_demo_owner
  REVOKE ALL ON SCHEMA public FROM PUBLIC;
  REVOKE CREATE ON SCHEMA public FROM edugabon_demo_app;
  REVOKE CREATE ON SCHEMA public FROM edugabon_demo_migrator;
  GRANT USAGE ON SCHEMA public TO edugabon_demo_migrator;
  ALTER SCHEMA public OWNER TO edugabon_demo_owner;

  FOR r IN
    SELECT c.oid::regclass::text AS qualified
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm')
      AND pg_get_userbyid(c.relowner) <> 'edugabon_demo_owner'
  LOOP
    EXECUTE format('ALTER TABLE %s OWNER TO edugabon_demo_owner', r.qualified);
  END LOOP;

  FOR r IN
    SELECT c.oid::regclass::text AS qualified
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'S'
      AND pg_get_userbyid(c.relowner) <> 'edugabon_demo_owner'
  LOOP
    EXECUTE format('ALTER SEQUENCE %s OWNER TO edugabon_demo_owner', r.qualified);
  END LOOP;
END $$;

-- 7. Privilèges par défaut minimaux pour tout futur objet créé par le propriétaire
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_demo_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO edugabon_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_demo_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO edugabon_demo_app;

-- Nettoyage des paramètres de session contenant les mots de passe (aucun affichage)
\o /dev/null
SELECT set_config('edugabon.migrator_pw', '', false),
       set_config('edugabon.app_pw', '', false);
\o
