#!/usr/bin/env bash
# Réinitialisation STRICTEMENT LIMITÉE à l'environnement de démonstration Docker Compose.
# Refuse formellement toute exécution hors DEMO ou sans confirmation explicite.
set -euo pipefail

if [[ "${1:-}" != "--confirm-demo-reset" ]]; then
  echo "Usage : APP_ENV=demo bash scripts/reset-demo-db.sh --confirm-demo-reset" >&2
  echo "ATTENTION : supprime UNIQUEMENT le volume PostgreSQL DEMO (docker-compose.demo.yml)." >&2
  exit 1
fi

if [[ "${APP_ENV:-}" != "demo" ]]; then
  echo "REFUS SÉCURITÉ : APP_ENV doit valoir exactement 'demo' (reçu : '${APP_ENV:-}')." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "ERREUR : Docker n'est pas installé sur cette machine." >&2
  exit 1
fi

ENV_FILE="${DEMO_ENV_FILE:-.env.demo}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERREUR : fichier '$ENV_FILE' introuvable. Copiez .env.example vers .env.demo d'abord." >&2
  exit 1
fi

echo "==> Arrêt et suppression du volume DEMO uniquement (edugabon_demo_pgdata)..."
docker compose --env-file "$ENV_FILE" -f docker-compose.demo.yml down -v

echo "==> Reconstruction propre de la démo..."
docker compose --env-file "$ENV_FILE" -f docker-compose.demo.yml up --build -d

echo "==> Démo réinitialisée. Identifiants locaux dans le volume /app/.local/demo-credentials.json."
