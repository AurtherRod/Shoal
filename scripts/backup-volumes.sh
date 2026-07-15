#!/usr/bin/env bash
# ShoalAI Volume Backup Script
# Archives all workspace volumes with AES-256 encryption.
#
# Usage: ./scripts/backup-volumes.sh
#
# Environment:
#   BACKUP_ENCRYPTION_KEY - Required. Used for AES-256-CBC encryption of archives.
#
# Backups are stored in /var/lib/shoal/backups/ with timestamp and workspace ID.
# Retention: backups older than 30 days are automatically pruned.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"

VOLUMES_DIR="/var/lib/shoal/volumes"
BACKUPS_DIR="/var/lib/shoal/backups"
RETENTION_DAYS=30
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Load encryption key from environment or .env file
load_encryption_key() {
  if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    if [ -f "$ENV_FILE" ]; then
      BACKUP_ENCRYPTION_KEY=$(grep -E "^BACKUP_ENCRYPTION_KEY=" "$ENV_FILE" | cut -d'=' -f2-)
    fi
  fi

  if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    log_error "BACKUP_ENCRYPTION_KEY is not set. Set it in the environment or .env file."
    exit 1
  fi
}

# Check prerequisites
check_prerequisites() {
  if ! command -v openssl &> /dev/null; then
    log_error "openssl is not installed. Required for backup encryption."
    exit 1
  fi

  if [ ! -d "$VOLUMES_DIR" ]; then
    log_error "Volumes directory not found: $VOLUMES_DIR"
    exit 1
  fi

  sudo mkdir -p "$BACKUPS_DIR"
  sudo chmod 700 "$BACKUPS_DIR"
}

# Archive a single workspace volume directory
backup_volume() {
  local volume_path="$1"
  local volume_name
  volume_name=$(basename "$volume_path")

  local archive_name="${volume_name}_${TIMESTAMP}.tar.gz.enc"
  local archive_path="${BACKUPS_DIR}/${archive_name}"

  log_info "Backing up: $volume_path -> $archive_name"

  # Create tar archive and encrypt with AES-256-CBC
  tar -czf - -C "$VOLUMES_DIR" "$volume_name" 2>/dev/null | \
    openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
      -pass "pass:${BACKUP_ENCRYPTION_KEY}" \
      -out "$archive_path"

  if [ $? -eq 0 ]; then
    local size
    size=$(du -sh "$archive_path" | cut -f1)
    log_info "  Archived: $archive_name ($size)"
  else
    log_error "  Failed to backup: $volume_name"
    return 1
  fi
}

# Prune old backups beyond retention period
prune_old_backups() {
  log_info "Pruning backups older than ${RETENTION_DAYS} days..."

  local count
  count=$(find "$BACKUPS_DIR" -name "*.tar.gz.enc" -mtime +"$RETENTION_DAYS" | wc -l)

  if [ "$count" -gt 0 ]; then
    find "$BACKUPS_DIR" -name "*.tar.gz.enc" -mtime +"$RETENTION_DAYS" -delete
    log_info "Pruned $count old backup(s)."
  else
    log_info "No old backups to prune."
  fi
}

# Main execution
main() {
  log_info "=== ShoalAI Volume Backup ==="
  log_info "Timestamp: $TIMESTAMP"
  echo ""

  load_encryption_key
  check_prerequisites

  local backup_count=0
  local error_count=0

  # Find all workspace volume directories (skip postgres which has its own backup)
  for volume_dir in "$VOLUMES_DIR"/*/; do
    # Skip if not a directory or is the postgres data dir
    [ -d "$volume_dir" ] || continue
    local dirname
    dirname=$(basename "$volume_dir")
    if [ "$dirname" = "postgres" ]; then
      log_info "Skipping postgres (use pg_dump for database backups)."
      continue
    fi

    if backup_volume "$volume_dir"; then
      backup_count=$((backup_count + 1))
    else
      error_count=$((error_count + 1))
    fi
  done

  echo ""
  prune_old_backups

  echo ""
  log_info "=== Backup Complete ==="
  log_info "Backed up: $backup_count volume(s)"
  if [ "$error_count" -gt 0 ]; then
    log_warn "Errors: $error_count"
  fi
  log_info "Backup location: $BACKUPS_DIR"
  echo ""
  log_info "To restore a backup:"
  log_info "  openssl enc -aes-256-cbc -d -salt -pbkdf2 -iter 100000 \\"
  log_info "    -pass 'pass:YOUR_KEY' -in backup.tar.gz.enc | tar -xzf - -C /var/lib/shoal/volumes/"
}

main "$@"
