-- ═══════════════════════════════════════════════════════════════════
--  05_rate_limit_tables.sql — Tables de limitation SANS migration implicite
--
--  NON EXÉCUTÉ EN PHASE 1D.3.
--  Exécuter avec le RÔLE MIGRATEUR de l'espace cible :
--     psql "$DATABASE_URL"          -c "SET ROLE edugabon_demo_migrator;" \
--          -v ON_ERROR_STOP=1 -f scripts/sql/05_rate_limit_tables.sql
--     psql "$DEMO_DATABASE_URL"     -c "SET ROLE edugabon_prod_migrator;" \
--          -v ON_ERROR_STOP=1 -f scripts/sql/05_rate_limit_tables.sql
--
--  Avant : le code exécutait `CREATE TABLE IF NOT EXISTS` à chaque
--  requête sensible (migration implicite + privilège CREATE requis).
--  Maintenant : le code CONSTATE uniquement la présence des tables
--  (src/lib/server/security/rate-limit.ts) et échoue explicitement si
--  elles manquent.
--
--  Idempotent : IF NOT EXISTS. Les privilèges DML sont accordés par
--  02_grants.sql (ALL TABLES) et par 03_default_privileges.sql (futur).
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  key               text PRIMARY KEY,
  count             integer NOT NULL DEFAULT 0,
  window_started_at text    NOT NULL,
  updated_at        text    NOT NULL
);

CREATE TABLE IF NOT EXISTS account_lock (
  key          text PRIMARY KEY,
  attempts     integer NOT NULL DEFAULT 0,
  locked_until text    NOT NULL,
  updated_at   text    NOT NULL
);

-- Contrôle : les deux tables doivent être visibles dans le schéma courant
SELECT current_schema() AS schema,
       to_regclass('rate_limit_buckets') AS rate_limit,
       to_regclass('account_lock') AS account_lock;
