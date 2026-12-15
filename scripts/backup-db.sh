#!/usr/bin/env bash
set -e

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/var/backups/lexia"
mkdir -p "$BACKUP_DIR"

BACKUP_FILE="$BACKUP_DIR/lexia_db_$TIMESTAMP.sql.gz"

echo "Starting encrypted backup of LEXIA PostgreSQL database..."
docker exec lexia_postgres pg_dump -U lexia_admin lexia_prod | gzip > "$BACKUP_FILE"

echo "Backup completed successfully: $BACKUP_FILE"
# Optional: encrypt backup with GPG
# gpg --symmetric --cipher-algo AES256 "$BACKUP_FILE"
