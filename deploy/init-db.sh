#!/bin/sh
# One-time setup: creates the resume_intel database and the app's own login (resume_app),
# then the tables. Safe to run again: it skips whatever already exists.
# Run from the deploy folder after the database container is up:
#   sh init-db.sh
set -eu
cd "$(dirname "$0")"
compose="docker compose -f docker-compose.prod.yml"

# The passwords are read inside the container, from deploy/.env.db.
$compose exec -T db sh -c '/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -b -Q "
IF DB_ID(N'"'"'resume_intel'"'"') IS NULL CREATE DATABASE resume_intel;
IF SUSER_ID(N'"'"'resume_app'"'"') IS NULL
  EXEC(N'"'"'CREATE LOGIN resume_app WITH PASSWORD = N'"''"'$APP_DB_PASSWORD'"''"', CHECK_POLICY = ON'"'"');
"'
$compose exec -T db sh -c '/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -b -d resume_intel -Q "
IF USER_ID(N'"'"'resume_app'"'"') IS NULL CREATE USER resume_app FOR LOGIN resume_app;
ALTER ROLE db_owner ADD MEMBER resume_app;
"'
echo "Database and login ready. Creating the tables..."
$compose run --rm api alembic upgrade head
echo "Done."
