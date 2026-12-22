#!/usr/bin/env bash
# Restore test: dump a database that uses forced RLS, restore it elsewhere and compare the rows.
# Usage: PG_CONTAINER=<postgres container> BACKUP_PASSWORD=<crm_backup password> docker/backup/test-restore.sh
# Requires `npm run db:setup` (creates the roles). Only touches the two *_backup_test_* databases.
set -euo pipefail
export MSYS_NO_PATHCONV=1
: "${PG_CONTAINER:?}" "${BACKUP_PASSWORD:?}"
SRC=crm_backup_test_src DST=crm_backup_test_dst VOL="crm-backup-test-$$" IMG=crm-backup:test

sql() { docker exec -i "$PG_CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -qAt -d "$1"; }
run() { docker run --rm --network "container:$PG_CONTAINER" -v "$VOL:/backup" "$@"; }
drop() { printf 'DROP DATABASE IF EXISTS %s WITH (FORCE);\nDROP DATABASE IF EXISTS %s WITH (FORCE);\n' "$SRC" "$DST" | sql postgres; }
cleanup() { drop || true; docker volume rm -f "$VOL" >/dev/null || true; }
trap cleanup EXIT

docker build -q -f docker/backup/Dockerfile -t "$IMG" . >/dev/null
docker volume create "$VOL" >/dev/null
run --user root "$IMG" chown postgres /backup
drop 2>/dev/null
printf 'CREATE DATABASE %s OWNER crm_owner;\nCREATE DATABASE %s OWNER crm_owner;\n' "$SRC" "$DST" | sql postgres
sql "$SRC" <<'SQL'
SET ROLE crm_owner;
CREATE TABLE lead_probe (id int PRIMARY KEY, organization_id text NOT NULL, name text NOT NULL);
INSERT INTO lead_probe SELECT i, 'org-' || i % 3, 'Zoë ' || i FROM generate_series(1, 500) i;
ALTER TABLE lead_probe ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_probe FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON lead_probe USING (organization_id = current_setting('app.current_org_id', true));
SQL

# An expired dump must be pruned; an unrelated file must be left alone.
run --user postgres "$IMG" sh -c 'touch -d "2020-01-01 00:00" /backup/crm-old.dump /backup/other.txt'
run -e BACKUP_DATABASE_URL="postgresql://crm_backup:$BACKUP_PASSWORD@localhost:5432/$SRC" -e BACKUP_REMOTE=/backup "$IMG"
files=$(run "$IMG" ls /backup)
[[ "$files" != *crm-old.dump* && "$files" == *other.txt* ]] || { echo "Opschonen klopt niet: $files"; exit 1; }

run "$IMG" sh -c 'cat /backup/crm-2*.dump' | docker exec -i "$PG_CONTAINER" pg_restore -U postgres --exit-on-error -d "$DST"
check="SELECT count(*), md5(string_agg(id || organization_id || name, ',' ORDER BY id)) FROM lead_probe"
want=$(echo "$check" | sql "$SRC") got=$(echo "$check" | sql "$DST")
rls=$(echo "SELECT relforcerowsecurity FROM pg_class WHERE relname = 'lead_probe'" | sql "$DST")
[[ "$want" == 500\|* && "$want" == "$got" && "$rls" == t ]] || { echo "Herstel klopt niet: $want / $got / rls=$rls"; exit 1; }
echo "Hersteltest geslaagd: 500 rijen identiek, RLS hersteld, oude dump opgeruimd."
