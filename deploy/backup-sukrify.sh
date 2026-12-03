#!/usr/bin/env bash
set -euo pipefail

DB_PATH="${SOKRA_DB_PATH:-/var/lib/sokra/sokra.db}"
BACKUP_DIR="${SOKRA_BACKUP_DIR:-/var/backups/sukrify}"
RETENTION_DAYS="${SOKRA_BACKUP_RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%Y-%m-%d_%H-%M-%S)"
TEMP_BACKUP="$BACKUP_DIR/sukrify-$STAMP.db.tmp"
DESTINATION="$BACKUP_DIR/sukrify-$STAMP.db.gz"

# sqlite3 .backup is safe while the app is running.
sqlite3 "$DB_PATH" ".backup '$TEMP_BACKUP'"
gzip -9 -c "$TEMP_BACKUP" > "$DESTINATION"
rm -f "$TEMP_BACKUP"
chmod 600 "$DESTINATION"

find "$BACKUP_DIR" -type f -name 'sukrify-*.db.gz' -mtime +"$RETENTION_DAYS" -delete

echo "Backup written to $DESTINATION"
