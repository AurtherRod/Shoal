#!/usr/bin/env bash
# ShoalAI Production Deployment Script
# Initializes Docker Swarm (if needed), deploys the stack, and runs migrations.
#
# Usage: ./scripts/deploy.sh [--skip-migrations]
#
# Environment:
#   Requires a .env file in the project root with all production secrets.
#   See .env.example for the full list of required variables.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
STACK_NAME="shoalai"
STACK_FILE="$PROJECT_ROOT/docker-stack.yml"
ENV_FILE="$PROJECT_ROOT/.env"
SKIP_MIGRATIONS=false

# Parse arguments
for arg in "$@"; do
  case $arg in
    --skip-migrations)
      SKIP_MIGRATIONS=true
      shift
      ;;
    *)
      echo "Unknown argument: $arg"
      exit 1
      ;;
  esac
done

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Check prerequisites
check_prerequisites() {
  log_info "Checking prerequisites..."

  if ! command -v docker &> /dev/null; then
    log_error "Docker is not installed. Please install Docker first."
    exit 1
  fi

  if [ ! -f "$STACK_FILE" ]; then
    log_error "Stack file not found at $STACK_FILE"
    exit 1
  fi

  if [ ! -f "$ENV_FILE" ]; then
    log_error ".env file not found at $ENV_FILE. Copy .env.example and fill in production values."
    exit 1
  fi

  log_info "Prerequisites OK."
}

# Initialize Docker Swarm if not already active
init_swarm() {
  local swarm_state
  swarm_state=$(docker info --format '{{.Swarm.LocalNodeState}}')

  if [ "$swarm_state" = "active" ]; then
    log_info "Docker Swarm is already initialized."
  else
    log_info "Initializing Docker Swarm..."
    docker swarm init
    log_info "Docker Swarm initialized successfully."
  fi
}

# Create required host directories
create_directories() {
  log_info "Creating required host directories..."

  sudo mkdir -p /var/lib/shoal/volumes/postgres
  sudo mkdir -p /var/lib/shoal/backups
  sudo chmod 700 /var/lib/shoal/backups

  log_info "Directories created."
}

# Load environment variables and deploy the stack
deploy_stack() {
  log_info "Deploying stack '$STACK_NAME'..."

  # Export all variables from .env for docker stack deploy
  set -a
  # shellcheck source=/dev/null
  source "$ENV_FILE"
  set +a

  docker stack deploy -c "$STACK_FILE" "$STACK_NAME"

  log_info "Stack deployed. Waiting for services to start..."
}

# Wait for services to become ready
wait_for_services() {
  local max_wait=120
  local waited=0
  local interval=5

  log_info "Waiting for services to be running (timeout: ${max_wait}s)..."

  while [ $waited -lt $max_wait ]; do
    local total
    local running
    total=$(docker stack services "$STACK_NAME" --format '{{.Replicas}}' | wc -l)
    running=$(docker stack services "$STACK_NAME" --format '{{.Replicas}}' | grep -c "1/1" || true)

    if [ "$running" -eq "$total" ] && [ "$total" -gt 0 ]; then
      log_info "All $total services are running."
      return 0
    fi

    echo -n "."
    sleep $interval
    waited=$((waited + interval))
  done

  echo ""
  log_warn "Timeout waiting for services. Current status:"
  docker stack services "$STACK_NAME"
  return 1
}

# Run database migrations
run_migrations() {
  if [ "$SKIP_MIGRATIONS" = true ]; then
    log_info "Skipping migrations (--skip-migrations flag set)."
    return 0
  fi

  log_info "Running database migrations..."

  # Find the API container
  local api_container
  api_container=$(docker ps --filter "name=${STACK_NAME}_api" --format '{{.ID}}' | head -1)

  if [ -z "$api_container" ]; then
    log_error "Could not find API container. Migrations skipped."
    return 1
  fi

  docker exec "$api_container" node dist/config/migrationRunner.js up

  log_info "Migrations completed successfully."
}

# Main execution
main() {
  log_info "=== ShoalAI Production Deployment ==="
  log_info "Stack: $STACK_NAME"
  log_info "Config: $STACK_FILE"
  echo ""

  check_prerequisites
  init_swarm
  create_directories
  deploy_stack
  wait_for_services
  run_migrations

  echo ""
  log_info "=== Deployment Complete ==="
  log_info "Dashboard: https://dashboard.${DOMAIN:-shoalai.cloud}"
  log_info "Health:    https://dashboard.${DOMAIN:-shoalai.cloud}/api/health"
  echo ""
  log_info "View services: docker stack services $STACK_NAME"
  log_info "View logs:     docker service logs ${STACK_NAME}_api"
}

main "$@"
