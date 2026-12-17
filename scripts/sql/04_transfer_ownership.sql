-- ═══════════════════════════════════════════════════════════════════
--  04_transfer_ownership.sql — Transfert de propriété CIBLÉ (phase 1D.3)
--
--  NON EXÉCUTÉ EN PHASE 1D.3.  À exécuter APRÈS SAUVEGARDE et APRÈS
--  avoir enregistré l'inventaire (requête ci-dessous).
--
--  ⚠ REASSIGN OWNED BY postgres … est INTERDIT : la commande est
--    transverse à toute la base (public + demo + objets futurs) et
--    s'accompagne de révocations qui affaibliraient postgres.
--    On ne transfère QUE les objets inventoriés, par schéma.
--
--  postgres reste le compte d'administration technique de la base.
-- ═══════════════════════════════════════════════════════════════════

-- ── ÉTAPE 0 : sauvegarde de l'inventaire (AVANT toute modification) ──
-- psql -Atc "SELECT n.nspname||'.'||c.relname||' '||pg_get_userbyid(c.relowner)
--            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
--            WHERE n.nspname IN ('public','demo') AND c.relkind='r'" > backup_owners.txt

-- ── ÉTAPE 1 : propriété du schéma DEMO (public) ─────────────────────
ALTER SCHEMA public OWNER TO edugabon_demo_owner;

-- ── ÉTAPE 2 : propriété de chaque TABLE de public (les index suivent
--               automatiquement leur table : aucune opération séparée) ──
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass::text AS qualified
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE %s OWNER TO edugabon_demo_owner', r.qualified);
  END LOOP;
END $$;

-- ── ÉTAPE 3 : espace de QUARANTAINE (ancien schéma demo) ─────────────
-- Garde IF EXISTS : le schéma peut être absent (base neuve).
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'demo') THEN
    EXECUTE 'ALTER SCHEMA demo OWNER TO edugabon_demo_owner';
    FOR r IN
      SELECT c.oid::regclass::text AS qualified
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'demo' AND c.relkind = 'r'
    LOOP
      EXECUTE format('ALTER TABLE %s OWNER TO edugabon_demo_owner', r.qualified);
    END LOOP;
  END IF;
END $$;

-- ── ÉTAPE 4 : espace PRODUCTION ─────────────────────────────────────
-- Le schéma est créé par 01_roles.sql. Si les objets ont été créés par
-- postgres (ex. drizzle-kit push lancé sans le rôle migrateur), on les
-- transfère ciblément à edugabon_prod_owner.
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'prod') THEN
    EXECUTE 'ALTER SCHEMA prod OWNER TO edugabon_prod_owner';
    FOR r IN
      SELECT c.oid::regclass::text AS qualified
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'prod' AND c.relkind = 'r' AND pg_get_userbyid(c.relowner) = 'postgres'
    LOOP
      EXECUTE format('ALTER TABLE %s OWNER TO edugabon_prod_owner', r.qualified);
    END LOOP;
  END IF;
END $$;

-- ── CONTRÔLE : il ne doit rester AUCUN objet « postgres » hors pg_catalog
SELECT n.nspname AS schema, pg_get_userbyid(c.relowner) AS proprietaire, count(*)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public','demo','prod')
GROUP BY 1,2 ORDER BY 1,2;
