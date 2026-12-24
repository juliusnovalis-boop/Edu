-- ═══════════════════════════════════════════════════════════════════
--  demo_grant_and_audit.sql — Droits minimaux + audit bloquant DEMO
--
--  À exécuter après les migrations DDL dans la base DEMO autonome.
--  Garantit que :
--    • edugabon_demo_app dispose uniquement de USAGE + DML (aucun CREATE).
--    • edugabon_demo_app et edugabon_demo_migrator ne sont ni superuser,
--      ni CREATEDB, ni CREATEROLE, ni BYPASSRLS.
--    • edugabon_demo_owner est NOLOGIN.
--    • Aucun objet de `public` n'appartient au superuser postgres.
-- ═══════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on

GRANT USAGE ON SCHEMA public TO edugabon_demo_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, edugabon_demo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO edugabon_demo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO edugabon_demo_app;

DO $$
DECLARE
  v_owner_bad int;
  v_app record;
  v_mig record;
  v_own record;
BEGIN
  SELECT * INTO v_app FROM pg_roles WHERE rolname = 'edugabon_demo_app';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : rôle edugabon_demo_app absent.';
  END IF;
  IF v_app.rolsuper OR v_app.rolcreatedb OR v_app.rolcreaterole OR v_app.rolbypassrls OR NOT v_app.rolcanlogin THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : attributs invalides sur edugabon_demo_app (super=%, createdb=%, createrole=%, bypassrls=%, login=%).',
      v_app.rolsuper, v_app.rolcreatedb, v_app.rolcreaterole, v_app.rolbypassrls, v_app.rolcanlogin;
  END IF;

  IF has_schema_privilege('edugabon_demo_app', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : edugabon_demo_app possède CREATE sur public.';
  END IF;
  IF NOT has_schema_privilege('edugabon_demo_app', 'public', 'USAGE') THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : edugabon_demo_app ne possède pas USAGE sur public.';
  END IF;
  IF has_database_privilege('edugabon_demo_app', current_database(), 'CREATE') THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : edugabon_demo_app possède CREATE sur la base %.', current_database();
  END IF;

  SELECT * INTO v_mig FROM pg_roles WHERE rolname = 'edugabon_demo_migrator';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : rôle edugabon_demo_migrator absent.';
  END IF;
  IF v_mig.rolsuper OR v_mig.rolcreatedb OR v_mig.rolcreaterole OR v_mig.rolbypassrls OR v_mig.rolinherit OR NOT v_mig.rolcanlogin THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : attributs invalides sur edugabon_demo_migrator (super=%, createdb=%, createrole=%, bypassrls=%, inherit=%, login=%).',
      v_mig.rolsuper, v_mig.rolcreatedb, v_mig.rolcreaterole, v_mig.rolbypassrls, v_mig.rolinherit, v_mig.rolcanlogin;
  END IF;

  SELECT * INTO v_own FROM pg_roles WHERE rolname = 'edugabon_demo_owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : rôle edugabon_demo_owner absent.';
  END IF;
  IF v_own.rolsuper OR v_own.rolcreatedb OR v_own.rolcreaterole OR v_own.rolbypassrls OR v_own.rolcanlogin THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : attributs invalides sur edugabon_demo_owner.';
  END IF;

  SELECT count(*) INTO v_owner_bad
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
    AND pg_get_userbyid(c.relowner) <> 'edugabon_demo_owner';
  IF v_owner_bad > 0 THEN
    RAISE EXCEPTION 'AUDIT ÉCHOUÉ : % objet(s) dans public n''appartiennent pas à edugabon_demo_owner.', v_owner_bad;
  END IF;
END $$;

SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
       has_schema_privilege(rolname, 'public', 'USAGE') AS schema_usage,
       has_schema_privilege(rolname, 'public', 'CREATE') AS schema_create
FROM pg_roles
WHERE rolname IN ('edugabon_demo_owner', 'edugabon_demo_migrator', 'edugabon_demo_app')
ORDER BY rolname;
