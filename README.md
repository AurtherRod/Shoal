# ShoalAI Backend

Single-node PaaS for deploying open-source business apps (Twenty CRM, Chatwoot) as isolated Docker Swarm services on a 2 vCPU / 8 GB RAM VPS.

## Architecture

- **Runtime**: Node.js 20 / Express / TypeScript
- **Orchestrator**: Docker Swarm (single-node)
- **Reverse Proxy**: Traefik v3 with automatic Let's Encrypt TLS
- **Database**: PostgreSQL 16 with schema-level tenant isolation
- **AI Layer**: Shoal_Agent with per-app connectors

## Prerequisites

- Ubuntu 22.04+ (or any Linux with Docker support)
- Docker Engine 24+
- A domain with DNS pointing `*.shoalai.cloud` to the VPS IP
- Cloudflare DNS API token for Let's Encrypt DNS challenge

## Environment Variables

Copy `.env.example` to `.env` and fill in production values:

| Variable                | Description                                                  | Required |
| ----------------------- | ------------------------------------------------------------ | -------- |
| `DATABASE_URL`          | PostgreSQL connection string                                 | Yes      |
| `POSTGRES_USER`         | PostgreSQL username                                          | Yes      |
| `POSTGRES_PASSWORD`     | PostgreSQL password                                          | Yes      |
| `POSTGRES_DB`           | PostgreSQL database name                                     | Yes      |
| `JWT_SECRET`            | Secret key for signing JWT tokens (min 32 chars)             | Yes      |
| `PORT`                  | API server port (default: 3000)                              | No       |
| `NODE_ENV`              | Environment (`production` or `development`)                  | No       |
| `DOCKER_SOCKET_PATH`    | Path to Docker socket (default: `/var/run/docker.sock`)      | No       |
| `API_IMAGE`             | Docker image for the API (default: `shoalai/backend:latest`) | No       |
| `DOMAIN`                | Base domain (default: `shoalai.cloud`)                       | Yes      |
| `ACME_EMAIL`            | Email for Let's Encrypt notifications                        | Yes      |
| `CF_DNS_API_TOKEN`      | Cloudflare DNS API token for wildcard cert provisioning      | Yes      |
| `BACKUP_ENCRYPTION_KEY` | AES-256 key for volume backup encryption                     | Yes      |
| `LLM_API_KEY`           | API key for LLM provider (OpenAI, etc.)                      | Yes      |
| `LLM_API_URL`           | LLM API endpoint (default: `https://api.openai.com/v1`)      | No       |

## Quick Start (Local Development)

```bash
# Install dependencies
npm install

# Start local services (PostgreSQL, Traefik)
docker compose up -d

# Run migrations
npm run migrate

# Start dev server with hot-reload
npm run dev
```

The API is available at `http://localhost:3000`.

## Production Deployment

### 1. Build the Docker image

```bash
docker build -t shoalai/backend:latest .
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with production secrets
chmod 600 .env
```

### 3. Deploy with the deployment script

```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

The deploy script will:

1. Check prerequisites (Docker, .env file, stack file)
2. Initialize Docker Swarm if not already active
3. Create required host directories (`/var/lib/shoal/volumes/`, `/var/lib/shoal/backups/`)
4. Deploy the full stack (Traefik, PostgreSQL, API)
5. Wait for all services to reach a healthy state (up to 120s)
6. Run database migrations inside the API container

To skip migrations (e.g., on a re-deploy with no schema changes):

```bash
./scripts/deploy.sh --skip-migrations
```

### 4. Verify deployment

```bash
# Check service status
docker stack services shoalai

# Check API health
curl https://dashboard.shoalai.cloud/api/health

# View API logs
docker service logs shoalai_api
```

## Volume Backups

Workspace volumes are stored at `/var/lib/shoal/volumes/{workspace_id}/{app_name}`. The backup script archives these with AES-256-CBC encryption.

```bash
chmod +x scripts/backup-volumes.sh
./scripts/backup-volumes.sh
```

Backups are stored in `/var/lib/shoal/backups/` and automatically pruned after 30 days.

### Restore a backup

```bash
openssl enc -aes-256-cbc -d -salt -pbkdf2 -iter 100000 \
  -pass 'pass:YOUR_BACKUP_ENCRYPTION_KEY' \
  -in /var/lib/shoal/backups/workspace_20240101_120000.tar.gz.enc | \
  tar -xzf - -C /var/lib/shoal/volumes/
```

### Scheduled backups (cron)

Add to crontab for daily backups at 2 AM:

```bash
0 2 * * * /opt/shoal/scripts/backup-volumes.sh >> /var/log/shoal-backup.log 2>&1
```

## Traefik Configuration

Traefik is configured via:

- **Static config**: `traefik.yml` — entrypoints, cert resolvers, providers
- **Dynamic config**: Docker Swarm service labels in `docker-stack.yml`

Key features:

- HTTP → HTTPS redirect (301 permanent)
- Wildcard TLS cert for `*.shoalai.cloud` via Let's Encrypt DNS challenge (Cloudflare)
- 30-second proxy timeout (dial, response header, idle)
- Docker Swarm provider with automatic service discovery

## Stack Management

```bash
# View running services
docker stack services shoalai

# Scale the API (if needed)
docker service scale shoalai_api=2

# Update a service image
docker service update --image shoalai/backend:v1.1 shoalai_api

# Remove the stack
docker stack rm shoalai

# Leave swarm (resets everything)
docker swarm leave --force
```

## Database Migrations

```bash
# Run pending migrations
npm run migrate

# Rollback last migration
npm run migrate:rollback
```

In production, migrations run automatically during deployment via the deploy script, or manually:

```bash
docker exec $(docker ps -q -f name=shoalai_api) node dist/config/migrationRunner.js up
```

## Testing

```bash
# Run all tests
npm test

# Unit tests only
npm run test:unit

# Property-based tests
npm run test:property

# Integration tests
npm run test:integration
```

## Project Structure

```
├── src/
│   ├── app.ts                 # Express app setup
│   ├── server.ts              # HTTP server entry point
│   ├── config/                # Database, env, migrations
│   ├── middleware/            # Auth, error handling
│   ├── routes/                # API route handlers
│   ├── services/              # Business logic
│   ├── models/                # Data models
│   ├── types/                 # TypeScript type declarations
│   └── utils/                 # Shared utilities
├── migrations/                # SQL migration files
├── tests/                     # Unit, property, integration tests
├── scripts/
│   ├── deploy.sh              # Production deployment
│   └── backup-volumes.sh      # Encrypted volume backups
├── docker-compose.yml         # Local development
├── docker-stack.yml           # Production Swarm stack
├── traefik.yml                # Traefik static configuration
├── Dockerfile                 # Multi-stage production build
└── .env.example               # Environment variable template
```

## Memory Budget

| Component                | Allocation  |
| ------------------------ | ----------- |
| Docker Swarm daemon      | 200 MB      |
| Traefik                  | 128 MB      |
| PostgreSQL               | 512 MB      |
| Backend API              | 256 MB      |
| Shoal_Agent              | 512 MB      |
| OS / headroom            | 440 MB      |
| **Infrastructure total** | **2048 MB** |
| **Available for apps**   | **6144 MB** |

## License

Proprietary. All rights reserved.
