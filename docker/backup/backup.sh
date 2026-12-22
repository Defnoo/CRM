#!/bin/sh
# Dumps the database, checks that the archive is readable, uploads it, then removes old dumps.
# Old dumps are only removed after a successful upload.
set -eu
umask 077

: "${BACKUP_DATABASE_URL:?ontbreekt (verbinding als crm_backup)}"
: "${BACKUP_REMOTE:?ontbreekt (rclone-doel, bijv. :s3:bucket/daily)}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

name="crm-$(date -u +%Y%m%dT%H%M%SZ).dump"
file="/tmp/$name"
trap 'rm -f "$file"' EXIT

pg_dump --dbname="$BACKUP_DATABASE_URL" --format=custom --file="$file"
pg_restore --list "$file" >/dev/null
rclone copyto "$file" "$BACKUP_REMOTE/$name"
rclone lsf "$BACKUP_REMOTE" --include "$name" | grep -qx "$name"
echo "Back-up opgeslagen: $name ($(wc -c <"$file") bytes)"

rclone delete "$BACKUP_REMOTE" --include 'crm-*.dump' --min-age "${RETENTION_DAYS}d"
echo "Aantal bewaarde back-ups: $(rclone lsf "$BACKUP_REMOTE" --include 'crm-*.dump' | wc -l)"
