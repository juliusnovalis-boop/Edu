-- ═══════════════════════════════════════════════════════════════════
--  03_default_privileges.sql — Objets FUTURS (phase 1D.3)
--
--  NON EXÉCUTÉ EN PHASE 1D.3.
--  Les privilèges par défaut sont posés par le RÔLE PROPRIÉTAIRE, dans
--  le schéma concerné : tout objet créé ensuite par le propriétaire
--  hérite automatiquement des droits de l'application correspondante.
--
--  Aucun CREATE n'est accordé : les futures tables appartiennent au
--  propriétaire et ne sont créées que par les rôles migrateurs.
-- ═══════════════════════════════════════════════════════════════════

-- Espace DEMO (schéma public)
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_demo_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO edugabon_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_demo_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO edugabon_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_demo_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO edugabon_demo_app;

-- Espace PRODUCTION (schéma prod)
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_prod_owner IN SCHEMA prod
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO edugabon_prod_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_prod_owner IN SCHEMA prod
  GRANT USAGE, SELECT ON SEQUENCES TO edugabon_prod_app;
ALTER DEFAULT PRIVILEGES FOR ROLE edugabon_prod_owner IN SCHEMA prod
  GRANT EXECUTE ON FUNCTIONS TO edugabon_prod_app;

-- Inventaire des privilèges par défaut (doit montrer 6 entrées)
SELECT pg_get_userbyid(defaclrole) AS role,
       defaclnamespace::regnamespace::text AS schema,
       defaclobjtype AS type, defaclacl AS privileges
FROM pg_default_acl ORDER BY 1, 2, 3;

-- ── Inventaire des TYPES PERSONNALISÉS et FONCTIONS existants ───────
-- Aucun type personnalisé ni fonction applicatif dans public/demo
-- (vérifié en phase 1D.2 : 0 fonction, 0 type, 0 séquence).
SELECT n.nspname AS schema, t.typname AS type
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname IN ('public','demo','prod') AND t.typtype = 'e';

SELECT n.nspname AS schema, p.proname AS fonction
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','demo','prod');
