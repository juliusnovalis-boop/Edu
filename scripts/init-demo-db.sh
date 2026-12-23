#!/usr/bin/env bash
# Initialise et peuple de manière idempotente une base PostgreSQL 16 de DÉMONSTRATION.
# Refuse formellement toute exécution en production ou sur un schéma `prod`.
set -euo pipefail

if [[ "${APP_ENV:-}" != "demo" ]]; then
  echo "REFUS SÉCURITÉ : APP_ENV doit valoir exactement 'demo' (reçu : '${APP_ENV:-}')." >&2
  exit 1
fi

if [[ "${NODE_ENV:-}" == "production" && "${ALLOW_DEMO_IN_CONTAINER:-true}" != "true" ]]; then
  echo "REFUS SÉCURITÉ : NODE_ENV=production interdit." >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERREUR : DATABASE_URL manquante." >&2
  exit 1
fi

DB_NAME="$(psql "$DATABASE_URL" -Atc "SELECT current_database();")"
DB_SCHEMA="$(psql "$DATABASE_URL" -Atc "SELECT current_schema();")"

if [[ "$DB_SCHEMA" == "prod" ]]; then
  echo "REFUS SÉCURITÉ : schéma 'prod' détecté — initialisation DEMO refusée." >&2
  exit 1
fi

ALLOWED="${DEMO_SEED_ALLOWED_DB:-edugabon_demo,edugabon_test}"
IFS=',' read -r -a ALLOWED_ARR <<< "$ALLOWED"
OK=0
for a in "${ALLOWED_ARR[@]}"; do
  if [[ "$(echo "$a" | xargs)" == "$DB_NAME" ]]; then
    OK=1
    break
  fi
done
if [[ "$OK" -ne 1 ]]; then
  echo "REFUS SÉCURITÉ : base '$DB_NAME' non autorisée (DEMO_SEED_ALLOWED_DB=$ALLOWED)." >&2
  exit 1
fi

echo "==> [init-demo-db] Base vérifiée : $DB_NAME (schéma : $DB_SCHEMA)"

TABLE_EXISTS="$(psql "$DATABASE_URL" -Atc "SELECT to_regclass('public.establishments') IS NOT NULL;")"
if [[ "$TABLE_EXISTS" != "t" ]]; then
  echo "==> [init-demo-db] Export du schéma de base via drizzle-kit export..."
  SCHEMA_SQL="$(mktemp)"
  trap 'rm -f "$SCHEMA_SQL"' EXIT
  npx drizzle-kit export --config=drizzle.prod.config.ts > "$SCHEMA_SQL"
  if grep -q '"public"\.' "$SCHEMA_SQL"; then
    echo "ERREUR : référence \"public\". codée en dur dans l'export Drizzle." >&2
    exit 1
  fi
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SCHEMA_SQL"
else
  echo "==> [init-demo-db] Schéma de base déjà présent — aucune recréation."
fi

echo "==> [init-demo-db] Application idempotente des migrations drizzle/0000..0009..."
export PGOPTIONS="-c search_path=public"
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
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "drizzle/$f"
  fi
done

echo "==> [init-demo-db] Contrôle des 9 contraintes/index..."
node scripts/check-migrations.mjs --db --schema=public

echo "==> [init-demo-db] Peuplement idempotent DEMO (aucun SUPER_ADMIN créé)..."
NODE_ENV=development APP_ENV=demo npx tsx scripts/seed-demo-complete.ts

echo "==> [init-demo-db] Terminé."
