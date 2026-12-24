#!/usr/bin/env bash
# Initialise et peuple de manière idempotente une base PostgreSQL 16 de DÉMONSTRATION.
#
# GARDE-FOUS ABSOLUS (F-DEMO-01 / F-DEMO-02 / F-DEMO-03 / F-DEMO-05) :
#   - Refuse par défaut (ALLOW_DEMO_IN_CONTAINER doit valoir explicitement 'true').
#   - Refuse APP_ENV != 'demo' (absent, 'production', 'test', etc.).
#   - Refuse NODE_ENV=production sans jamais le réécrire silencieusement.
#   - Valide le nom de base indépendamment de DEMO_DB_NAME / DEMO_SEED_ALLOWED_DB
#     (règle stricte ^[a-z][a-z0-9_]*_demo$, refus postgres/app_db/*prod*/*_test).
#   - Verrouille strictement le schéma sur `public` AVANT toute commande Drizzle/psql.
#   - En mode Docker Compose (variables DEMO_DB_BOOTSTRAP_*), sépare strictement :
#       1) bootstrap (postgres)       → crée/vérifie rôles & propriété schéma `public`
#       2) migrator (NOINHERIT+owner) → DDL export + migrations 0000..0009
#       3) app (DML seul, NO CREATE)  → seed idempotent + runtime backend
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/demo-guard.sh
source "$SCRIPT_DIR/lib/demo-guard.sh"

# ── 0. Validation fail-closed de l'environnement (aucun contournement NODE_ENV) ──
demo_validate_env "true" || exit 1

# Verrouillage PGOPTIONS AVANT toute commande Drizzle ou psql
export PGOPTIONS="-c search_path=public"

NARROW_ALLOWLIST="${DEMO_SEED_ALLOWED_DB:-}"

url_encode() {
  node -e 'process.stdout.write(encodeURIComponent(process.argv[1] || ""));' "$1"
}

run_as_owner() {
  local mig_url="$1"
  local sql_file="$2"
  (
    printf 'SET ROLE edugabon_demo_owner;\n'
    cat "$sql_file"
  ) | psql "$mig_url" -v ON_ERROR_STOP=1 -f -
}

BOOTSTRAP_MODE=0
if [[ -n "${DEMO_DB_BOOTSTRAP_USER:-}" || -n "${DEMO_DB_BOOTSTRAP_PASSWORD:-}" ]]; then
  BOOTSTRAP_MODE=1
fi

if [[ "$BOOTSTRAP_MODE" -eq 1 ]]; then
  # ── Mode rôles séparés (Docker Compose `db-init`) ────────────────────────────
  : "${DEMO_DB_HOST:?DEMO_DB_HOST manquant}"
  DEMO_DB_PORT="${DEMO_DB_PORT:-5432}"
  DEMO_DB_NAME="${DEMO_DB_NAME:-}"
  DEMO_DB_BOOTSTRAP_USER="${DEMO_DB_BOOTSTRAP_USER:?DEMO_DB_BOOTSTRAP_USER manquant}"
  DEMO_DB_BOOTSTRAP_PASSWORD="${DEMO_DB_BOOTSTRAP_PASSWORD:?DEMO_DB_BOOTSTRAP_PASSWORD manquant}"
  DEMO_DB_MIGRATOR_USER="${DEMO_DB_MIGRATOR_USER:-edugabon_demo_migrator}"
  DEMO_DB_MIGRATOR_PASSWORD="${DEMO_DB_MIGRATOR_PASSWORD:?DEMO_DB_MIGRATOR_PASSWORD manquant}"
  DEMO_DB_APP_USER="${DEMO_DB_APP_USER:-edugabon_demo_app}"
  DEMO_DB_APP_PASSWORD="${DEMO_DB_APP_PASSWORD:?DEMO_DB_APP_PASSWORD manquant}"

  demo_validate_db_name "$DEMO_DB_NAME" "$NARROW_ALLOWLIST" || exit 1

  if [[ "$DEMO_DB_APP_USER" == "$DEMO_DB_BOOTSTRAP_USER" || "$DEMO_DB_APP_USER" == "postgres" ]]; then
    demo_guard_fail "DEMO_DB_APP_USER ('$DEMO_DB_APP_USER') ne peut pas être le compte bootstrap/superuser."
    exit 1
  fi
  if [[ "$DEMO_DB_APP_USER" != "edugabon_demo_app" ]]; then
    demo_guard_fail "DEMO_DB_APP_USER doit valoir 'edugabon_demo_app' (reçu : '$DEMO_DB_APP_USER')."
    exit 1
  fi
  if [[ "$DEMO_DB_MIGRATOR_USER" != "edugabon_demo_migrator" ]]; then
    demo_guard_fail "DEMO_DB_MIGRATOR_USER doit valoir 'edugabon_demo_migrator' (reçu : '$DEMO_DB_MIGRATOR_USER')."
    exit 1
  fi
  if [[ "$DEMO_DB_APP_PASSWORD" == "$DEMO_DB_BOOTSTRAP_PASSWORD" || "$DEMO_DB_APP_PASSWORD" == "$DEMO_DB_MIGRATOR_PASSWORD" || "$DEMO_DB_MIGRATOR_PASSWORD" == "$DEMO_DB_BOOTSTRAP_PASSWORD" ]]; then
    demo_guard_fail "Les mots de passe bootstrap, migrator et app doivent être strictement distincts."
    exit 1
  fi

  ENC_BOOT_USER="$(url_encode "$DEMO_DB_BOOTSTRAP_USER")"
  ENC_BOOT_PW="$(url_encode "$DEMO_DB_BOOTSTRAP_PASSWORD")"
  ENC_MIG_USER="$(url_encode "$DEMO_DB_MIGRATOR_USER")"
  ENC_MIG_PW="$(url_encode "$DEMO_DB_MIGRATOR_PASSWORD")"
  ENC_APP_USER="$(url_encode "$DEMO_DB_APP_USER")"
  ENC_APP_PW="$(url_encode "$DEMO_DB_APP_PASSWORD")"

  BOOTSTRAP_URL="postgresql://${ENC_BOOT_USER}:${ENC_BOOT_PW}@${DEMO_DB_HOST}:${DEMO_DB_PORT}/${DEMO_DB_NAME}?options=-c%20search_path%3Dpublic"
  MIGRATOR_URL="postgresql://${ENC_MIG_USER}:${ENC_MIG_PW}@${DEMO_DB_HOST}:${DEMO_DB_PORT}/${DEMO_DB_NAME}?options=-c%20search_path%3Dpublic"
  APP_URL="postgresql://${ENC_APP_USER}:${ENC_APP_PW}@${DEMO_DB_HOST}:${DEMO_DB_PORT}/${DEMO_DB_NAME}?options=-c%20search_path%3Dpublic"

  echo "==> [init-demo-db] Vérification de la cible bootstrap..."
  demo_verify_live_target "$BOOTSTRAP_URL" "$NARROW_ALLOWLIST" "false" || exit 1
  echo "==> [init-demo-db] Base bootstrap vérifiée : $DEMO_LIVE_DB (schéma : $DEMO_LIVE_SCHEMA, search_path : $DEMO_LIVE_SEARCH_PATH)"

  echo "==> [init-demo-db] Initialisation des rôles à privilèges minimaux (owner / migrator / app)..."
  DEMO_DB_NAME="$DEMO_DB_NAME" \
  DEMO_DB_MIGRATOR_PASSWORD="$DEMO_DB_MIGRATOR_PASSWORD" \
  DEMO_DB_APP_PASSWORD="$DEMO_DB_APP_PASSWORD" \
    psql "$BOOTSTRAP_URL" -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/sql/demo_bootstrap_roles.sql"

  echo "==> [init-demo-db] Vérification de la cible migrateur..."
  demo_verify_live_target "$MIGRATOR_URL" "$NARROW_ALLOWLIST" "true" || exit 1
else
  # ── Mode URL unique (ex. tests isolés ou exécution manuelle contrôlée) ──────
  demo_validate_database_url "${DATABASE_URL:-}" "$NARROW_ALLOWLIST" || exit 1
  demo_verify_live_target "$DATABASE_URL" "$NARROW_ALLOWLIST" "false" || exit 1
  MIGRATOR_URL="$DATABASE_URL"
  APP_URL="$DATABASE_URL"
  echo "==> [init-demo-db] Base vérifiée : $DEMO_LIVE_DB (schéma : $DEMO_LIVE_SCHEMA, search_path : $DEMO_LIVE_SEARCH_PATH)"
fi

# ── 1. Création initiale du schéma de base via Drizzle (si absent) ────────────
TABLE_EXISTS="$(psql "$MIGRATOR_URL" -v ON_ERROR_STOP=1 -Atc "SELECT to_regclass('public.establishments') IS NOT NULL;")"
if [[ "$TABLE_EXISTS" != "t" ]]; then
  echo "==> [init-demo-db] Export du schéma de base via drizzle-kit export (config demo)..."
  SCHEMA_SQL="$(mktemp)"
  trap 'rm -f "$SCHEMA_SQL"' EXIT
  DATABASE_URL="$MIGRATOR_URL" DEMO_DATABASE_URL="$MIGRATOR_URL" \
    npx drizzle-kit export --config=drizzle.config.demo.ts > "$SCHEMA_SQL"
  if grep -q '"public"\.' "$SCHEMA_SQL"; then
    echo "ERREUR : référence \"public\". codée en dur dans l'export Drizzle." >&2
    exit 1
  fi
  if [[ "$BOOTSTRAP_MODE" -eq 1 ]]; then
    run_as_owner "$MIGRATOR_URL" "$SCHEMA_SQL"
  else
    psql "$MIGRATOR_URL" -v ON_ERROR_STOP=1 -f "$SCHEMA_SQL"
  fi
else
  echo "==> [init-demo-db] Schéma de base déjà présent — aucune recréation."
fi

# ── 2. Application idempotente des migrations drizzle/0000..0009 ──────────────
echo "==> [init-demo-db] Application idempotente des migrations drizzle/0000..0009..."
for f in \
  0000_unify_access.sql \
  0001_teacher_assignments.sql \
  0002_knowledge_resources.sql \
  0003_students_user_id.sql \
  0004_multi_etablissements.sql \
  0005_security_rate_limit.sql \
  0006_document_center_communications.sql \
  0007_multi_school_isolation.sql \
  0008_qr_security.sql \
  0009_repair_knowledge_tables.sql; do
  if [[ -f "drizzle/$f" ]]; then
    echo "   -> $f"
    if [[ "$BOOTSTRAP_MODE" -eq 1 ]]; then
      run_as_owner "$MIGRATOR_URL" "drizzle/$f"
    else
      psql "$MIGRATOR_URL" -v ON_ERROR_STOP=1 -f "drizzle/$f"
    fi
  fi
done

# ── 3. Droits minimaux & audit bloquant des privilèges (mode rôles séparés) ───
if [[ "$BOOTSTRAP_MODE" -eq 1 ]]; then
  echo "==> [init-demo-db] Application et audit des privilèges minimaux..."
  psql "$BOOTSTRAP_URL" -v ON_ERROR_STOP=1 -f "$SCRIPT_DIR/sql/demo_grant_and_audit.sql"
  echo "==> [init-demo-db] Vérification de la connexion applicative non-superuser..."
  demo_verify_live_target "$APP_URL" "$NARROW_ALLOWLIST" "true" || exit 1
fi

# ── 4. Contrôle des 9 contraintes/index ───────────────────────────────────────
echo "==> [init-demo-db] Contrôle des 9 contraintes/index..."
DATABASE_URL="$APP_URL" node scripts/check-migrations.mjs --db --schema=public

# ── 5. Peuplement idempotent DEMO (NODE_ENV non modifié ; rôle DML seul) ──────
echo "==> [init-demo-db] Peuplement idempotent DEMO (aucun SUPER_ADMIN créé)..."
APP_ENV=demo ALLOW_DEMO_IN_CONTAINER=true DATABASE_URL="$APP_URL" npx tsx scripts/seed-demo-complete.ts

echo "==> [init-demo-db] Terminé."
