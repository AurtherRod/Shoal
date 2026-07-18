# Shoal — System Architecture Document

## Table of Contents

1. [Platform Overview](#platform-overview)
2. [Multi-Server Architecture (Hetzner)](#multi-server-architecture-hetzner)
3. [Server Provisioning Flow](#server-provisioning-flow)
4. [Control Plane vs User Server](#control-plane-vs-user-server)
5. [App Marketplace & Deployment](#app-marketplace--deployment)
6. [Agent Action Dispatch System](#agent-action-dispatch-system)
7. [Read-Only Agent Capabilities](#read-only-agent-capabilities)
8. [Security & Tenant Isolation](#security--tenant-isolation)
9. [Billing Model](#billing-model)
10. [Environment Setup](#environment-setup)
11. [Future Extensions](#future-extensions)

---

## Platform Overview

Shoal is a **managed app marketplace platform** where each user gets a dedicated Hetzner server. Users buy a server tier, Shoal provisions it automatically via the Hetzner API, and the user can then install open-source business apps (n8n, Twenty CRM, Chatwoot, Uptime Kuma, etc.) from the Shoal marketplace onto their own server.

An AI agent (Shoal_Agent) runs in the background, powered by the user's configured LLM key, providing:

- Natural language queries across all installed apps
- Lifecycle actions (restart, stop, uninstall) via conversational prompts
- Cross-app intelligence (correlating data between apps)

---

## Multi-Server Architecture (Hetzner)

### Model

```
User signs up → selects server tier → pays → Hetzner API provisions server →
server is assigned to user account → user installs apps from marketplace
```

### System Diagram

```
┌──────────────────────────────────────────────────────────┐
│                 Shoal Control Plane                        │
│            (central hosted service — shoalai.cloud)        │
│                                                            │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐ ┌────────────┐  │
│  │  Auth &  │ │ Hetzner  │ │  Server   │ │   App      │  │
│  │ Billing  │ │   API    │ │ Registry  │ │ Marketplace│  │
│  └──────────┘ └──────────┘ └───────────┘ └────────────┘  │
│                                                            │
│  ┌──────────┐ ┌──────────┐ ┌───────────┐                  │
│  │  Agent   │ │ Dashboard│ │  Webhook  │                  │
│  │ Service  │ │   API    │ │ Receiver  │                  │
│  └──────────┘ └──────────┘ └───────────┘                  │
└─────────────────────────┬────────────────────────────────┘
                          │
                          │  SSH / Agent Daemon (encrypted)
                          │
          ┌───────────────┼───────────────┐
          ▼               ▼               ▼
   ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
   │  User A's   │ │  User B's   │ │  User C's   │
   │  Hetzner    │ │  Hetzner    │ │  Hetzner    │
   │  CX22       │ │  CX32       │ │  CX42       │
   │             │ │             │ │             │
   │ • Docker    │ │ • Docker    │ │ • Docker    │
   │ • Traefik   │ │ • Traefik   │ │ • Traefik   │
   │ • Shoal     │ │ • Shoal     │ │ • Shoal     │
   │   Daemon    │ │   Daemon    │ │   Daemon    │
   │ • n8n       │ │ • Twenty    │ │ • Chatwoot  │
   │ • Uptime    │ │ • Chatwoot  │ │ • n8n       │
   │   Kuma      │ │ • n8n       │ │ • Metabase  │
   └─────────────┘ └─────────────┘ └─────────────┘
```

### What Runs Where

| Component                    | Location      | Purpose                              |
| ---------------------------- | ------------- | ------------------------------------ |
| Auth, user accounts, billing | Control Plane | Central user management              |
| Hetzner API integration      | Control Plane | Provision/destroy servers            |
| Server registry              | Control Plane | Maps user_id → server IP, status     |
| App catalog/marketplace      | Control Plane | Available apps, images, configs      |
| Agent LLM calls              | Control Plane | Processes prompts, calls OpenAI      |
| Dashboard frontend           | Control Plane | User-facing UI                       |
| Docker Engine                | User Server   | Runs app containers                  |
| Traefik                      | User Server   | Reverse proxy, TLS, routing          |
| Shoal Daemon                 | User Server   | Receives commands from control plane |
| App containers               | User Server   | The actual deployed apps             |
| App connectors               | User Server   | Expose app data to agent             |

---

## Server Provisioning Flow

### Step-by-Step

```
1. User selects server tier on dashboard (CX22 / CX32 / CX42)
2. User completes payment (Stripe)
3. Control Plane calls Hetzner API → create_server
4. Hetzner provisions server (30-90 seconds)
5. Control Plane receives server IP via Hetzner webhook/polling
6. Control Plane SSHs into new server, runs bootstrap script
7. Bootstrap installs: Docker, Traefik, Shoal Daemon, firewall rules
8. Shoal Daemon phones home → registers with Control Plane
9. Server status: "ready"
10. User can now install apps from marketplace
```

### Hetzner API Integration

```typescript
// New service: src/services/hetznerService.ts

interface ServerTier {
  id: string;
  name: string; // "Starter", "Pro", "Business"
  hetzner_type: string; // "cx22", "cx32", "cx42"
  vcpu: number;
  ram_gb: number;
  disk_gb: number;
  price_monthly: number; // What we charge (Hetzner cost + margin)
}

interface UserServer {
  id: string;
  user_id: string;
  hetzner_server_id: number;
  ip_address: string;
  tier: ServerTier;
  status:
    | "provisioning"
    | "bootstrapping"
    | "ready"
    | "error"
    | "suspended"
    | "destroying";
  domain: string; // e.g., user-slug.shoalai.cloud
  created_at: Date;
}

// Hetzner API calls
async function provisionServer(
  userId: string,
  tier: ServerTier,
): Promise<UserServer>;
async function destroyServer(serverId: string): Promise<void>;
async function getServerStatus(
  hetznerServerId: number,
): Promise<HetznerServerStatus>;
async function resizeServer(
  serverId: string,
  newTier: ServerTier,
): Promise<void>;
```

### Server Tiers

| Tier     | Hetzner Type | vCPU | RAM   | Disk   | App Capacity | Monthly Price |
| -------- | ------------ | ---- | ----- | ------ | ------------ | ------------- |
| Starter  | CX22         | 2    | 4 GB  | 40 GB  | 2-3 apps     | $X/mo         |
| Pro      | CX32         | 4    | 8 GB  | 80 GB  | 5-7 apps     | $Y/mo         |
| Business | CX42         | 8    | 16 GB | 160 GB | 10-15 apps   | $Z/mo         |

### Bootstrap Script (runs on new server)

```bash
#!/bin/bash
# /scripts/bootstrap-user-server.sh
# Executed via SSH after Hetzner provisions the server

set -e

# 1. System updates
apt-get update && apt-get upgrade -y

# 2. Install Docker
curl -fsSL https://get.docker.com | sh

# 3. Configure firewall (only allow 80, 443, and control plane IP for SSH)
ufw default deny incoming
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow from CONTROL_PLANE_IP to any port 22
ufw enable

# 4. Install Traefik (reverse proxy with auto TLS)
docker network create traefik-public
docker run -d \
  --name traefik \
  --restart always \
  -p 80:80 -p 443:443 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /etc/traefik:/etc/traefik \
  traefik:v3.0

# 5. Install Shoal Daemon (lightweight agent on user's server)
docker run -d \
  --name shoal-daemon \
  --restart always \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -e CONTROL_PLANE_URL=https://api.shoalai.cloud \
  -e SERVER_TOKEN=${SERVER_TOKEN} \
  shoalai/daemon:latest

# 6. Create app volume directories
mkdir -p /var/lib/shoal/volumes
mkdir -p /var/lib/shoal/backups

echo "Bootstrap complete"
```

---

## Control Plane vs User Server

### Communication Pattern

The Control Plane communicates with user servers via the **Shoal Daemon** — a lightweight service running on each user's server that:

- Maintains a persistent connection (WebSocket) to the Control Plane
- Receives commands: deploy, stop, restart, uninstall, get logs, get status
- Sends back: heartbeat, resource usage, app status changes
- Exposes app connector data to the agent

```
Control Plane                          User Server
     │                                      │
     │  WebSocket (persistent)              │
     │◄────────────────────────────────────►│
     │                                      │
     │  Command: deploy("n8n")              │
     │─────────────────────────────────────►│
     │                                      │ docker run n8n...
     │  Response: { status: "running",      │
     │             url: "n8n.user.shoal.." }│
     │◄─────────────────────────────────────│
     │                                      │
     │  Heartbeat (every 30s)               │
     │◄─────────────────────────────────────│
     │  { cpu: 45%, mem: 3.2GB, apps: [...]}│
```

### Shoal Daemon Responsibilities

```typescript
// Runs on each user's server as a Docker container

interface DaemonCommand {
  type:
    | "deploy"
    | "stop"
    | "restart"
    | "uninstall"
    | "status"
    | "logs"
    | "connector_query";
  payload: Record<string, unknown>;
  request_id: string;
}

interface DaemonHeartbeat {
  server_id: string;
  timestamp: Date;
  cpu_percent: number;
  memory_used_mb: number;
  memory_total_mb: number;
  disk_used_gb: number;
  apps: Array<{
    name: string;
    status: "running" | "stopped" | "error";
    memory_mb: number;
    uptime_seconds: number;
  }>;
}
```

### Why a Daemon (not raw SSH)?

| Approach            | Pros                                                              | Cons                                                                  |
| ------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| Raw SSH             | Simple, no daemon needed                                          | Slow (connection overhead), firewall complexity, no real-time updates |
| Daemon (WebSocket)  | Real-time, fast commands, heartbeat monitoring, offline detection | Extra component to maintain                                           |
| Docker API over TLS | Native Docker commands                                            | Complex cert management per server                                    |

The Daemon approach gives you real-time monitoring and instant command execution — critical for the AI agent to feel responsive.

---

## App Marketplace & Deployment

### How Deployment Works (New Model)

```
User clicks "Install n8n" on dashboard
    │
    ▼
Control Plane:
    1. Check user's server has enough resources (RAM, disk)
    2. Send deploy command to user's Shoal Daemon
    │
    ▼
Shoal Daemon (on user's server):
    3. Pull Docker image
    4. Create container with Traefik labels (auto-routing)
    5. Start container
    6. Report back: status + assigned URL
    │
    ▼
Control Plane:
    7. Store app_instance record (user_id, server_id, app_name, url)
    8. Register connector for agent access
    9. Return URL to user: n8n.userslug.shoalai.cloud
```

### App Catalog (same as current, hosted on Control Plane)

```sql
-- Unchanged from current system
SELECT app_name, docker_image, image_tag, memory_mb, description
FROM app_catalog;
```

### DNS & Routing

Each user's server gets a wildcard subdomain:

- Server domain: `userslug.shoalai.cloud` → points to user's Hetzner IP
- App URLs: `n8n.userslug.shoalai.cloud`, `twenty.userslug.shoalai.cloud`
- Traefik on user's server handles TLS (Let's Encrypt) and routing

DNS setup (automated via Cloudflare API on provisioning):

```
*.userslug.shoalai.cloud → A record → user's Hetzner IP
```

---

## Agent Action Dispatch System

The Shoal_Agent processes user prompts and can both query data and execute lifecycle actions.

### Architecture

```
User Prompt (via dashboard chat)
    │
    ▼
┌─────────────────────────────────┐
│  POST /api/workspaces/:wsId/    │
│       agent/prompt              │
│  { message: "restart n8n" }     │
└─────────────┬───────────────────┘
              │
              ▼
┌─────────────────────────────────┐
│       agentService.ts           │
│  (runs on Control Plane)        │
│                                  │
│  1. Check AI credits             │
│  2. Classify intent (LLM)       │
│  3. If action → dispatch        │
│  4. If query → fetch via daemon │
└─────────────┬───────────────────┘
              │
              ▼
┌─────────────────────────────────┐
│     Intent Classification       │
│  (LLM with function calling)    │
│                                  │
│  Determines:                     │
│  • type: query | action          │
│  • If action → which one         │
│  • Target app name               │
└─────────┬───────────┬───────────┘
          │           │
     query│           │action
          ▼           ▼
┌──────────────┐  ┌────────────────────┐
│  Connector   │  │  Action Dispatcher │
│  Query via   │  │                    │
│  Daemon      │  │  • resolve app     │
│  (remote)    │  │  • check safety    │
│              │  │  • send command     │
│              │  │    via daemon       │
└──────────────┘  └────────────────────┘
```

### Supported Actions

| Action        | Trigger Examples                    | Confirmation         | Execution Path                          |
| ------------- | ----------------------------------- | -------------------- | --------------------------------------- |
| **restart**   | "restart n8n", "reboot chatwoot"    | No                   | Control Plane → Daemon → docker restart |
| **stop**      | "stop twenty", "shut down n8n"      | No                   | Control Plane → Daemon → docker stop    |
| **uninstall** | "uninstall n8n", "remove chatwoot"  | **Yes — warn first** | Control Plane → Daemon → full teardown  |
| **status**    | "is n8n running?", "check apps"     | No                   | Control Plane → Daemon → docker inspect |
| **deploy**    | "install n8n", "deploy uptime-kuma" | No                   | Control Plane → Daemon → docker run     |

### LLM Function Calling Schema

```json
{
  "functions": [
    {
      "name": "restart_app",
      "description": "Restart a deployed app instance",
      "parameters": {
        "type": "object",
        "properties": {
          "app_name": {
            "type": "string",
            "description": "Name of the app (e.g. n8n, twenty, chatwoot)"
          }
        },
        "required": ["app_name"]
      }
    },
    {
      "name": "stop_app",
      "description": "Stop a running app instance",
      "parameters": {
        "type": "object",
        "properties": {
          "app_name": {
            "type": "string",
            "description": "Name of the app to stop"
          }
        },
        "required": ["app_name"]
      }
    },
    {
      "name": "uninstall_app",
      "description": "Permanently remove an app. Destructive — data archived but app fully removed.",
      "parameters": {
        "type": "object",
        "properties": {
          "app_name": {
            "type": "string",
            "description": "Name of the app to uninstall"
          }
        },
        "required": ["app_name"]
      }
    },
    {
      "name": "get_status",
      "description": "Get live status and resource usage of a deployed app",
      "parameters": {
        "type": "object",
        "properties": {
          "app_name": {
            "type": "string",
            "description": "Name of the app to check"
          }
        },
        "required": ["app_name"]
      }
    },
    {
      "name": "deploy_app",
      "description": "Deploy a new app from the marketplace onto the user's server",
      "parameters": {
        "type": "object",
        "properties": {
          "app_name": {
            "type": "string",
            "description": "Name of the app from catalog"
          }
        },
        "required": ["app_name"]
      }
    }
  ]
}
```

### Uninstall Warning Flow

For destructive actions, the agent warns before executing:

```
User: "uninstall chatwoot"

Agent: "⚠️ Warning: Uninstalling Chatwoot will:
        • Stop the running container
        • Remove all app data from your server
        • Archive a backup (encrypted, stored 30 days)
        • Free up the memory for other apps

        This cannot be undone. Reply 'yes' to confirm."

User: "yes"

Agent: "Done — Chatwoot has been uninstalled from your server.
        Backup stored for 30 days if you need to restore."
```

### Confirmation State (Database)

```sql
CREATE TABLE agent_pending_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  server_id UUID NOT NULL REFERENCES user_servers(id),
  action_type VARCHAR(50) NOT NULL,
  app_name VARCHAR(100) NOT NULL,
  expires_at TIMESTAMP NOT NULL,  -- 5 minute window
  created_at TIMESTAMP DEFAULT NOW()
);
```

---

## Read-Only Agent Capabilities

The agent can query data from all installed apps via connectors (running on the Daemon):

| App             | What The Agent Can Answer                                            |
| --------------- | -------------------------------------------------------------------- |
| **Uptime Kuma** | "Which sites are down?", "Uptime for X this week?", "Any incidents?" |
| **n8n**         | "Which workflows failed?", "How many runs today?", "Show error logs" |
| **Twenty CRM**  | "New leads this week?", "Deals closing soon?", "Top customers?"      |
| **Chatwoot**    | "Open tickets?", "Average response time?", "Unresolved chats?"       |

### Cross-App Queries

The real power — LLM gets context from ALL running apps simultaneously:

- "Are any customers complaining about downtime?" → Chatwoot tickets + Uptime Kuma status
- "Give me a morning ops summary" → All apps combined
- "Is anything broken?" → Uptime Kuma monitors + n8n failures + Chatwoot queue

### Data Flow for Queries

```
Agent (Control Plane) → Daemon (User Server) → App API → Data
                     ← Response ←──────────────────────────┘
```

The Daemon runs app connectors locally (same network as the apps), so queries are fast with no external API calls.

---

## Security & Tenant Isolation

| Layer                   | Mechanism                                                                 |
| ----------------------- | ------------------------------------------------------------------------- |
| **Server-level**        | Each user has their own Hetzner server — complete isolation               |
| **Network**             | Firewall: only 80/443 open + SSH from Control Plane IP only               |
| **Communication**       | Daemon ↔ Control Plane via encrypted WebSocket with server-specific token |
| **Auth**                | JWT tokens for API, server tokens for Daemon auth                         |
| **Destructive actions** | Uninstall requires user confirmation (5-min expiry)                       |
| **Audit**               | All agent prompts + actions logged in `agent_audit_log`                   |
| **Backups**             | Volume backups encrypted with AES-256 before storage                      |
| **Non-payment**         | Server suspended (apps stopped), then destroyed after grace period        |

### Server Token Auth

Each user server gets a unique token at bootstrap:

```
Control Plane generates: SERVER_TOKEN = crypto.randomUUID()
Stored in: user_servers.daemon_token (hashed)
Daemon uses: SERVER_TOKEN in WebSocket handshake header
```

---

## Billing Model

### Flow

```
User selects tier → Stripe subscription created →
On payment success → Hetzner API provisions server →
Monthly recurring charge via Stripe
```

### Pricing Structure

```
Your price = Hetzner cost + margin + platform fee

Example:
  Hetzner CX22: ~€4.5/mo
  Your price:   $15/mo (covers infra + platform + support)
```

### Lifecycle Events

| Event                  | Action                                                 |
| ---------------------- | ------------------------------------------------------ |
| Payment success        | Provision server                                       |
| Subscription active    | Server running                                         |
| Payment failed         | Grace period (3 days) → suspend server (stop all apps) |
| Subscription cancelled | 7-day window to export data → destroy server           |
| Upgrade tier           | Hetzner resize API → restart server with new specs     |
| Downgrade tier         | Check current usage fits → resize down                 |

### Database Schema

```sql
CREATE TABLE user_servers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  hetzner_server_id INTEGER NOT NULL,
  ip_address INET NOT NULL,
  tier VARCHAR(50) NOT NULL,           -- 'starter', 'pro', 'business'
  status VARCHAR(50) NOT NULL,         -- 'provisioning', 'bootstrapping', 'ready', 'suspended', 'destroying'
  domain VARCHAR(255) NOT NULL,        -- 'userslug.shoalai.cloud'
  daemon_token_hash VARCHAR(255),
  stripe_subscription_id VARCHAR(255),
  ram_total_mb INTEGER NOT NULL,
  ram_used_mb INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE server_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id UUID NOT NULL REFERENCES user_servers(id),
  event_type VARCHAR(50) NOT NULL,     -- 'provisioned', 'bootstrapped', 'suspended', 'destroyed'
  details JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);
```

---

## Environment Setup

### Control Plane Environment

```env
# Existing
DATABASE_URL=postgresql://...
JWT_SECRET=your-jwt-secret
LLM_API_KEY=sk-your-openai-key
LLM_API_URL=https://api.openai.com/v1

# New — Hetzner
HETZNER_API_TOKEN=your-hetzner-api-token
HETZNER_SSH_KEY_ID=12345                    # Pre-uploaded SSH key ID
HETZNER_LOCATION=fsn1                       # Falkenstein datacenter (or nbg1, hel1)
HETZNER_IMAGE=ubuntu-22.04                  # Base OS image

# New — Billing
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...

# New — DNS
CLOUDFLARE_API_TOKEN=your-cf-token
CLOUDFLARE_ZONE_ID=your-zone-id

# New — Server Bootstrap
BOOTSTRAP_SCRIPT_URL=https://raw.githubusercontent.com/.../bootstrap.sh
DAEMON_IMAGE=shoalai/daemon:latest
```

### User Server Environment (set by bootstrap)

```env
CONTROL_PLANE_URL=https://api.shoalai.cloud
SERVER_TOKEN=unique-per-server-token
DOCKER_SOCKET_PATH=/var/run/docker.sock
```

---

## Future Extensions

| Feature                       | Description                                                      |
| ----------------------------- | ---------------------------------------------------------------- |
| **Scheduled actions**         | "Restart n8n every night at 2am"                                 |
| **Auto-healing**              | Daemon detects crashed app → auto-restart → notify user          |
| **Conditional actions**       | "If Uptime Kuma shows my site down for 5min, restart it"         |
| **Write actions**             | "Create a workflow in n8n", "Add a contact in Twenty"            |
| **Server snapshots**          | One-click backup of entire server state via Hetzner snapshot API |
| **Multi-region**              | Let users pick datacenter (EU, US, Asia)                         |
| **Custom domains**            | Users can point their own domain to their server                 |
| **Team access**               | Multiple users managing one server                               |
| **Marketplace contributions** | Let users submit Docker apps to the catalog                      |
| **Usage analytics**           | Dashboard showing resource trends, app performance               |
