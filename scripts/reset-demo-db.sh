#!/usr/bin/env bash
# Réinitialisation STRICTEMENT LIMITÉE à l'environnement de démonstration Docker Compose.
# Refuse formellement toute exécution hors DEMO, sans confirmation explicite,
# ou si le fichier d'environnement cible une base non conforme.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/demo-guard.sh
source "$SCRIPT_DIR/lib/demo-guard.sh"

DRY_RUN=0
if [[ "${1:-}" != "--confirm-demo-reset" ]]; then
  echo "Usage : APP_ENV=demo bash scripts/reset-demo-db.sh --confirm-demo-reset [--dry-run]" >&2
  echo "ATTENTION : supprime UNIQUEMENT les volumes DEMO du projet Docker Compose dédié." >&2
  exit 1
fi
if [[ "${2:-}" == "--dry-run" ]]; then
  DRY_RUN=1
elif [[ -n "${2:-}" ]]; then
  echo "Option inconnue : '${2}' (attendu : --dry-run ou vide)." >&2
  exit 1
fi

# 1. Validation de l'environnement appelant (aucun contournement NODE_ENV)
demo_validate_env "false" || exit 1

# 2. Validation du fichier d'environnement réellement utilisé (sans exécution shell)
ENV_FILE="${DEMO_ENV_FILE:-.env.demo}"
if [[ ! -f "$ENV_FILE" || -L "$ENV_FILE" ]]; then
  demo_guard_fail "Fichier d'environnement '$ENV_FILE' introuvable ou lien symbolique refusé."
  exit 1
fi

FILE_APP_ENV="$(demo_read_env_value "$ENV_FILE" "APP_ENV")"
if [[ "$FILE_APP_ENV" != "demo" ]]; then
  demo_guard_fail "APP_ENV dans '$ENV_FILE' doit valoir exactement 'demo' (reçu : '${FILE_APP_ENV}')."
  exit 1
fi

FILE_DB_NAME="$(demo_read_env_value "$ENV_FILE" "DEMO_DB_NAME")"
demo_validate_db_name "$FILE_DB_NAME" || exit 1

FILE_SCHEMA="$(demo_read_env_value "$ENV_FILE" "DEMO_DB_SCHEMA")"
if [[ -n "$FILE_SCHEMA" ]]; then
  demo_validate_schema "$FILE_SCHEMA" || exit 1
fi

FILE_PROJECT="$(demo_read_env_value "$ENV_FILE" "COMPOSE_PROJECT_NAME")"
PROJECT_NAME="${COMPOSE_PROJECT_NAME:-${FILE_PROJECT:-edugabon-demo}}"
if [[ "$PROJECT_NAME" == *prod* || "$PROJECT_NAME" == *production* ]]; then
  demo_guard_fail "Nom de projet Compose '$PROJECT_NAME' interdit (contient 'prod')."
  exit 1
fi

VOL_PG="${PROJECT_NAME}_edugabon_demo_pgdata"
VOL_LOCAL="${PROJECT_NAME}_edugabon_demo_local"

echo "==> Cible vérifiée avant réinitialisation DEMO :"
echo "    Fichier env     : $ENV_FILE"
echo "    Projet Compose  : $PROJECT_NAME"
echo "    Base DEMO       : $FILE_DB_NAME"
echo "    Schéma          : public"
echo "    Volumes ciblés  : $VOL_PG, $VOL_LOCAL"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "==> [DRY-RUN] Aucune opération Docker exécutée."
  exit 0
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "ERREUR : Docker n'est pas installé sur cette machine." >&2
  exit 1
fi

echo "==> Arrêt et suppression des volumes DEMO uniquement ($VOL_PG, $VOL_LOCAL)..."
docker compose --env-file "$ENV_FILE" -p "$PROJECT_NAME" -f docker-compose.demo.yml down -v

echo "==> Reconstruction propre de la démo..."
docker compose --env-file "$ENV_FILE" -p "$PROJECT_NAME" -f docker-compose.demo.yml up --build -d

echo "==> Démo réinitialisée. Identifiants locaux dans le volume $VOL_LOCAL (/app/.local/demo-credentials.json)."
