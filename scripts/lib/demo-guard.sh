#!/usr/bin/env bash
# EduGabon — Garde-fous shell centralisés et indépendants pour l'environnement DEMO.
# Aligné strictement sur scripts/lib/demo-guard.ts.
# À sourcer depuis init-demo-db.sh et reset-demo-db.sh (jamais de code destructif ici).

DEMO_REQUIRED_SCHEMA="public"
DEMO_DB_NAME_REGEX='^[a-z][a-z0-9_]*_demo$'

demo_guard_fail() {
  echo "REFUS SÉCURITÉ : $1" >&2
  return 1
}

# Valide APP_ENV, NODE_ENV et ALLOW_DEMO_IN_CONTAINER (fail-closed par défaut).
demo_validate_env() {
  local require_opt_in="${1:-true}"

  if [[ "${APP_ENV:-}" != "demo" ]]; then
    demo_guard_fail "APP_ENV doit valoir exactement 'demo' (reçu : '${APP_ENV:-}')."
    return 1
  fi

  if [[ "${NODE_ENV:-}" == "production" ]]; then
    demo_guard_fail "NODE_ENV=production interdit pour l'initialisation ou le seed DEMO (aucun contournement silencieux)."
    return 1
  fi

  if [[ "$require_opt_in" == "true" ]]; then
    local opt_in="${ALLOW_DEMO_IN_CONTAINER:-false}"
    if [[ "$opt_in" != "true" ]]; then
      demo_guard_fail "ALLOW_DEMO_IN_CONTAINER doit valoir explicitement 'true' (défaut fail-closed : 'false', reçu : '${opt_in}')."
      return 1
    fi
  fi

  local declared_schema="${DEMO_DB_SCHEMA:-${DB_SCHEMA:-}}"
  if [[ -n "$declared_schema" ]]; then
    demo_validate_schema "$declared_schema" || return 1
  fi

  return 0
}

# Valide le nom de base DEMO indépendamment de DEMO_DB_NAME / DEMO_SEED_ALLOWED_DB.
# Si DEMO_SEED_ALLOWED_DB est renseignée, elle ne peut QUE restreindre davantage (intersection).
demo_validate_db_name() {
  local name="${1:-}"
  local narrow_allowlist="${2:-}"

  # Trim espaces en tête/queue
  name="${name#"${name%%[![:space:]]*}"}"
  name="${name%"${name##*[![:space:]]}"}"

  if [[ -z "$name" ]]; then
    demo_guard_fail "Nom de base DEMO vide ou absent."
    return 1
  fi

  local lower
  lower="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')"

  case "$lower" in
    postgres|template0|template1|app_db|defaultdb|neondb|main)
      demo_guard_fail "Base réservée '$name' formellement interdite pour l'environnement DEMO."
      return 1
      ;;
  esac

  if [[ "$lower" == *prod* || "$lower" == *production* ]]; then
    demo_guard_fail "Base '$name' refusée : contient 'prod'/'production' (interdit en DEMO)."
    return 1
  fi

  if [[ "$lower" == *_test || "$lower" == "test" ]]; then
    demo_guard_fail "Base de test '$name' refusée sous APP_ENV=demo (ne pas mélanger demo et test)."
    return 1
  fi

  if [[ ! "$name" =~ $DEMO_DB_NAME_REGEX ]]; then
    demo_guard_fail "Base '$name' non conforme : format requis '${DEMO_DB_NAME_REGEX}' (ex. edugabon_demo)."
    return 1
  fi

  if [[ -n "$narrow_allowlist" ]]; then
    local ok=0
    local item
    IFS=',' read -r -a _demo_allowed_arr <<< "$narrow_allowlist"
    for item in "${_demo_allowed_arr[@]}"; do
      item="${item#"${item%%[![:space:]]*}"}"
      item="${item%"${item##*[![:space:]]}"}"
      if [[ "$item" == "$name" ]]; then
        ok=1
        break
      fi
    done
    if [[ "$ok" -ne 1 ]]; then
      demo_guard_fail "Base '$name' absente de la restriction explicite DEMO_SEED_ALLOWED_DB (${narrow_allowlist})."
      return 1
    fi
  fi

  return 0
}

# Valide le schéma effectif : uniquement `public`.
demo_validate_schema() {
  local schema="${1:-}"
  schema="${schema#"${schema%%[![:space:]]*}"}"
  schema="${schema%"${schema##*[![:space:]]}"}"

  if [[ -z "$schema" ]]; then
    demo_guard_fail "Schéma PostgreSQL effectif vide ou indéterminé."
    return 1
  fi
  if [[ "$schema" != "$DEMO_REQUIRED_SCHEMA" ]]; then
    demo_guard_fail "Schéma '$schema' refusé : seul le schéma '${DEMO_REQUIRED_SCHEMA}' est autorisé pour DEMO."
    return 1
  fi
  return 0
}

# Valide le search_path effectif : strictement `public` (aucun schéma secondaire).
demo_validate_search_path() {
  local sp="${1:-}"
  local cleaned
  cleaned="$(printf '%s' "$sp" | tr -d '[:space:]"')"
  if [[ -z "$cleaned" ]]; then
    demo_guard_fail "search_path PostgreSQL vide."
    return 1
  fi
  if [[ "$cleaned" != "$DEMO_REQUIRED_SCHEMA" ]]; then
    demo_guard_fail "search_path '$sp' refusé : attendu strictement '${DEMO_REQUIRED_SCHEMA}'."
    return 1
  fi
  return 0
}

# Extrait et valide une DATABASE_URL PostgreSQL via Node (aucune interpolation fragile).
demo_validate_database_url() {
  local url="${1:-}"
  local narrow_allowlist="${2:-}"

  if [[ -z "$url" ]]; then
    demo_guard_fail "DATABASE_URL manquante."
    return 1
  fi

  local parsed
  parsed="$(DEMO_CHECK_URL="$url" node -e '
    try {
      const u = new URL(process.env.DEMO_CHECK_URL || "");
      if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") {
        console.error("PROTO:" + u.protocol);
        process.exit(2);
      }
      const db = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
      const opts = u.searchParams.get("options") || "";
      console.log(db);
      console.log(opts);
    } catch {
      console.error("INVALID_URL");
      process.exit(2);
    }
  ')" || {
    demo_guard_fail "DATABASE_URL invalide (protocole postgres:// ou postgresql:// requis)."
    return 1
  }

  local db_name opts_val
  db_name="$(printf '%s\n' "$parsed" | sed -n '1p')"
  opts_val="$(printf '%s\n' "$parsed" | sed -n '2p')"

  demo_validate_db_name "$db_name" "$narrow_allowlist" || return 1

  if [[ -n "$opts_val" && "$opts_val" == *search_path* ]]; then
    local sp_part
    sp_part="$(printf '%s' "$opts_val" | sed -n 's/.*search_path[[:space:]]*=[[:space:]]*\([^[:space:]]*\).*/\1/p')"
    if [[ -n "$sp_part" ]]; then
      demo_validate_search_path "$sp_part" || return 1
    fi
  fi

  return 0
}

# Vérifie la cible PostgreSQL réelle via psql (fail-closed si la requête échoue).
demo_verify_live_target() {
  local url="$1"
  local narrow_allowlist="${2:-}"
  local expect_non_superuser="${3:-false}"

  local out
  if ! out="$(psql "$url" -v ON_ERROR_STOP=1 -AtF '|' -c "SELECT current_database(), COALESCE(current_schema(), ''), current_setting('search_path'), COALESCE((SELECT rolsuper::text FROM pg_roles WHERE rolname = current_user), 'unknown');")"; then
    demo_guard_fail "Impossible de vérifier la cible PostgreSQL réelle (base, schéma, search_path, rôle)."
    return 1
  fi

  local live_db live_schema live_sp live_super
  IFS='|' read -r live_db live_schema live_sp live_super <<< "$out"

  demo_validate_db_name "$live_db" "$narrow_allowlist" || return 1
  demo_validate_schema "$live_schema" || return 1
  demo_validate_search_path "$live_sp" || return 1

  if [[ "$expect_non_superuser" == "true" && "$live_super" != "false" ]]; then
    demo_guard_fail "La connexion applicative DEMO ne doit JAMAIS utiliser un rôle superutilisateur (rolsuper=${live_super})."
    return 1
  fi

  DEMO_LIVE_DB="$live_db"
  DEMO_LIVE_SCHEMA="$live_schema"
  DEMO_LIVE_SEARCH_PATH="$live_sp"
  DEMO_LIVE_SUPERUSER="$live_super"
  return 0
}

# Lit une clé exacte dans un fichier .env sans exécuter de code shell (pas de `source`).
demo_read_env_value() {
  local env_file="$1"
  local key="$2"
  DEMO_READ_FILE="$env_file" DEMO_READ_KEY="$key" node -e '
    const fs = require("node:fs");
    const file = process.env.DEMO_READ_FILE;
    const key = process.env.DEMO_READ_KEY;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    let value = "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const k = line.slice(0, eq).trim();
      if (k !== key) continue;
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith("\"") && v.endsWith("\"")) || (v.startsWith("\x27") && v.endsWith("\x27"))) {
        v = v.slice(1, -1);
      }
      value = v;
    }
    process.stdout.write(value);
  '
}
