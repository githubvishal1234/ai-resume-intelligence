#!/bin/sh
# Restores a backup made by backup.sh, replacing the current database and uploaded files.
# Run from the deploy folder:
#   sh restore.sh backups/2026-12-14_0230
# The site is down for the minute or two this takes.
set -eu
cd "$(dirname "$0")"
compose="docker compose -f docker-compose.prod.yml"
dir="${1:?Usage: sh restore.sh backups/<folder>}"
[ -f "$dir/resume_intel.bak" ] && [ -f "$dir/storage.tar.gz" ] || {
  echo "$dir must hold resume_intel.bak and storage.tar.gz"; exit 1;
}
printf 'This replaces the live database and files with %s. Type RESTORE to go on: ' "$dir"
read -r answer
[ "$answer" = "RESTORE" ] || { echo "Stopped; nothing changed."; exit 1; }

# 1. Uploaded files, while the API container is still up.
$compose exec -T api sh -c 'rm -rf /app/var/storage/* && tar xzf - -C /app/var' < "$dir/storage.tar.gz"

# 2. The database, with the app stopped so nothing writes during the restore.
$compose stop api web
$compose cp "$dir/resume_intel.bak" db:/var/opt/mssql/restore.bak
$compose exec -T db sh -c '/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -b \
  -Q "RESTORE DATABASE resume_intel FROM DISK = N'"'"'/var/opt/mssql/restore.bak'"'"' WITH REPLACE"'
$compose start api web
echo "Restored from $dir. Check: curl -s https://\$DOMAIN/api/v1/health/ready"
