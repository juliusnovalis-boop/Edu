#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════
#  migrate-to-architecture.sh — Migration RÉELLE vers l'architecture
#  « une base / deux espaces » (phases 1D.3 → 1D.5).
#
#  USAGE :
#    bash scripts/migrate-to-architecture.sh              # PRÉ-FLIGHT SEUL (lecture)
#    bash scripts/migrate-to-architecture.sh --execute    # EXÉCUTION (autorisation requise)
#
#  SÉCURITÉ :
#    • par défaut, AUCUNE écriture : le script vérifie et imprime le plan ;
#    • chaque étape VÉRIFIE SA CIBLE (base + schéma + rôle) avant de partir ;
#    • une sauvegarde complète est exigée avant la première écriture ;
#    • tout échec arrête le script (set -euo pipefail) → retour arrière documenté.
#
#  RETOUR ARRIÈRE : voir la section « rollback » imprimée par le pré-flight.
# ═══════════════════════════════════════════════════════════════════
set -euo pipefail

EXECUTE=false
[ "${1:-}" = "--execute" ] && EXECUTE=true

# Charge .env lorsque l'environnement du shell ne fournit pas la variable
# (aucune valeur n'est imprimée).
if [ -z "${DATABASE_URL:-}" ] && [ -f .env ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
  export DATABASE_URL
fi
ADMIN_URL="${ADMIN_URL:-${DATABASE_URL:?ADMIN_URL ou DATABASE_URL requis - compte administration}}"
APP_ENV=production

log()  { printf '  %s\n' "$*"; }
step() { printf '\n══ %s ══\n' "$*"; }

# Base de référence : NOM DE LA BASE DE L'ARCHITECTURE (une seule base).
# Fixée par défaut à app_db : une variable ADMIN_URL / DATABASE_URL erronée
# ne peut donc pas faire migrer une autre base. Surcharge possible UNIQUEMENT
# par EXPECTED_DATABASE (à valider explicitement par le chef de projet).
EXPECTED_DB="${EXPECTED_DATABASE:-app_db}"

# Vérifie la cible AVANT chaque commande : base, schéma attendu, rôle courant.
require_target() { # $1 = schéma attendu
  local expected="$1"
  local row
  row=$(psql "$ADMIN_URL" -Atc "SELECT current_database()||'|'||coalesce(current_schema(),'?')||'|'||current_user")
  local db schema role
  db=$(echo "$row" | cut -d'|' -f1); schema=$(echo "$row" | cut -d'|' -f2); role=$(echo "$row" | cut -d'|' -f3)
  if [ -n "$EXPECTED_DB" ] && [ "$db" != "$EXPECTED_DB" ]; then
    echo "[ABORT] base incohérente : '$db' au lieu de '$EXPECTED_DB' (schéma=$schema rôle=$role)" >&2
    exit 4
  fi
  if [ "$schema" != "$expected" ]; then
    echo "[ABORT] cible incohérente : schéma '$schema' au lieu de '$expected' (base=$db rôle=$role)" >&2
    exit 4
  fi
  log "cible vérifiée : base=$db schéma=$schema rôle=$role"
}

psql_a() { psql "$ADMIN_URL" -Atc "$1"; }

step "PRÉ-FLIGHT (aucune écriture)"
log "base attendue     : $EXPECTED_DB (EXPECTED_DATABASE surchargeable)"
if [ "$(psql_a "SELECT current_database()")" != "$EXPECTED_DB" ]; then
  echo "[ABORT] la base visée ($(psql_a "SELECT current_database()")) ne correspond pas à $EXPECTED_DB" >&2
  exit 4
fi
log "base cible        : $(psql_a "SELECT current_database()") (vérifiée)"
log "schéma courant    : $(psql_a "SELECT coalesce(current_schema(),'?')")"
log "rôle courant      : $(psql_a "SELECT current_user")"
log "superuser         : $(psql_a "SELECT rolsuper FROM pg_roles WHERE rolname=current_user")"
log "schéma prod existe: $(psql_a "SELECT count(*) FROM pg_namespace WHERE nspname='prod'")"
log "rôles edugabon    : $(psql_a "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'edugabon%'")/6"
log "default privileges: $(psql_a "SELECT count(*) FROM pg_default_acl")"
log "objets public/demo: $(psql_a "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','demo')")"
log ""
log "ÉTAPES PRÉVUES (exécutées uniquement avec --execute) :"
log "  1. npm run db:backup                       (sauvegarde OBLIGATOIRE)"
log "  2. scripts/sql/01_roles.sql                (rôles + schéma prod + search_path)"
log "  3. scripts/sql/02_grants.sql               (révocations + droits applicatifs)"
log "  4. scripts/sql/04_transfer_ownership.sql   (propriétaires ciblés, sans REASSIGN)"
log "  5. scripts/sql/03_default_privileges.sql   (objets futurs)"
log "  6. scripts/sql/05_rate_limit_tables.sql    (2 espaces, rôle migrateur)"
log "  7. npm run db:push:prod                    (structure seule, aucune donnée)"
log "  8. APP_ENV=production npm run admin:provision  (SUPER_ADMIN officiel)"
log "  9. npm run check:env:db sur les deux déploiements + test:isolation"
log ""
log "ROLLBACK : bash scripts/db-backup.sh restore <dump> && psql -f <roles.sql> && redéployer le build antérieur"

$EXECUTE || { printf '\n[PRÉ-FLIGHT TERMINÉ] Aucune écriture effectuée. Relancez avec --execute APRÈS autorisation.\n'; exit 0; }

step "ÉTAPE 1 — SAUVEGARDE"
bash "$(dirname "$0")/db-backup.sh" backup

step "ÉTAPE 2 — RÔLES"
require_target public
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sql/01_roles.sql"

step "ÉTAPE 3 — PRIVILÈGES"
require_target public
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sql/02_grants.sql"

step "ÉTAPE 4 — PROPRIÉTÉS"
require_target public
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sql/04_transfer_ownership.sql"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sql/03_default_privileges.sql"

step "ÉTAPE 5 — TABLES DE LIMITATION (espace DEMO)"
require_target public
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "SET ROLE edugabon_demo_migrator;" \
     -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sql/05_rate_limit_tables.sql"

step "ÉTAPE 6 — STRUCTURE DE PRODUCTION (aucune données)"
require_target prod
# La cible de la migration est FORCÉE : même base que le pré-flight,
# schéma prod imposé par drizzle.prod.config.ts — aucune variable
# erronée ne peut dériver la migration vers une autre base.
DATABASE_URL="$ADMIN_URL" APP_ENV=production npm run db:push:prod

step "ÉTAPE 7 — VÉRIFICATION DES DEUX ENVIRONNEMENTS"
log "public (DEMO) : $(psql_a "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'") tables"
log "prod  (PROD)  : $(psql_a "SELECT count(*) FROM information_schema.tables WHERE table_schema='prod'") tables"
log "prod vide      : $(psql_a "SELECT count(*) FROM prod.students") élève(s) (0 attendu)"
log "SUPER_ADMIN    : $(psql_a "SELECT count(*) FROM prod.app_users WHERE role='SUPER_ADMIN'") (0 ici — provisionnement séparé)"
log ""
printf '[MIGRATION TERMINÉE] Exécutez ensuite : APP_ENV=production npm run admin:provision\n'
