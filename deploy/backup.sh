#!/bin/sh
# Backs up the production database and uploaded files into deploy/backups/<date>/.
# Run from the deploy folder, daily (cron) and before every update:
#   sh backup.sh
# Copy the backups folder off the server too: a backup on the same disk is lost with it.
set -eu
cd "$(dirname "$0")"
compose="docker compose -f docker-compose.prod.yml"
stamp=$(date +%Y-%m-%d_%H%M)
out="backups/$stamp"
mkdir -p "$out"
umask 077  # backups hold personal data: readable by this user only

# 1. The database, with SQL Server's own backup (consistent while the app runs).
$compose exec -T db sh -c '/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -b \
  -Q "BACKUP DATABASE resume_intel TO DISK = N'"'"'/var/opt/mssql/backup.bak'"'"' WITH COMPRESSION, CHECKSUM, INIT"'
$compose cp db:/var/opt/mssql/backup.bak "$out/resume_intel.bak"

# 2. Uploaded resumes and photos.
$compose exec -T api tar czf - -C /app/var storage > "$out/storage.tar.gz"

# Keep the last 14.
ls -1d backups/*/ | head -n -14 | xargs -r rm -rf
echo "Backup written to deploy/$out"
