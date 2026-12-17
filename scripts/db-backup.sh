#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════
#  db-backup.sh — Sauvegarde & retour arrière EduGabon (phase 1D.3)
#
#  Usage :
#    bash scripts/db-backup.sh backup   → pg_dump -Fc + DDL + rôles
#    bash scripts/db-backup.sh restore <fichier.dump>
#    bash scripts/db-backup.sh verify  <fichier.dump>
#
#  Aucune exécution automatique. Ne touche jamais aux données sans
#  commande explicite de l'opérateur.
# ═══════════════════════════════════════════════════════════════════
set -euo pipefail

CMD="${1:-backup}"
URL="${DATABASE_URL:?DATABASE_URL requis}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$OUT_DIR"

case "$CMD" in
  backup)
    FULL="$OUT_DIR/appdb-$STAMP.dump"
    SCHEMA="$OUT_DIR/appdb-schema-$STAMP.sql"
    ROLES="$OUT_DIR/appdb-roles-$STAMP.sql"
    pg_dump -Fc "$URL" > "$FULL"
    chmod 600 "$FULL"
    pg_dump -s  "$URL" > "$SCHEMA"
    chmod 600 "$SCHEMA"
    # pg_dumpall accepte --dbname (et non --database-url) ; l'ancienne
    # commande échouait systématiquement et retombait sur un dump global.
    pg_dumpall --roles-only --dbname="$URL" > "$ROLES" 2>/dev/null \
      || pg_dumpall --roles-only > "$ROLES"
    chmod 600 "$ROLES"
    echo "[backup] données   : $FULL ($(stat -c%s "$FULL") octets)"
    echo "[backup] schéma    : $SCHEMA"
    echo "[backup] rôles/ACL : $ROLES"
    pg_restore --list "$FULL" | tail -1
    echo "[backup] OK — conservez les 3 fichiers avant toute migration."
    ;;
  verify)
    F="${2:?fichier dump requis}"
    pg_restore --list "$F" | wc -l | xargs echo "[verify] entrées indexées :"
    ;;
  restore)
    F="${2:?fichier dump requis}"
    echo "[restore] ATTENTION — restauration de $F dans $URL"
    read -r -p "Tapez RESTAURER pour confirmer : " CONFIRM
    [ "$CONFIRM" = "RESTAURER" ] || { echo "[restore] annulé."; exit 1; }
    pg_restore --clean --if-exists --no-owner -d "$URL" "$F"
    echo "[restore] terminé — relancer les tests d'isolation."
    ;;
  *)
    echo "usage : $0 {backup|verify <dump>|restore <dump>}"; exit 2 ;;
esac
