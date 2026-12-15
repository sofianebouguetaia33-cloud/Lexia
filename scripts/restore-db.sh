#!/usr/bin/env bash
set -e

if [ -z "$1" ]; then
  echo "Usage: $0 /path/to/backup.sql.gz"
  exit 1
fi

BACKUP_FILE="$1"

echo "Restoring LEXIA PostgreSQL database from $BACKUP_FILE..."
gunzip < "$BACKUP_FILE" | docker exec -i lexia_postgres psql -U lexia_admin -d lexia_prod

echo "Database restoration completed successfully."
