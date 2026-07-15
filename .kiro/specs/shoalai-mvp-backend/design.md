# Design Document: ShoalAI MVP Backend

## Overview

ShoalAI is a single-node PaaS running on a 2 vCPU / 8GB RAM Hostinger VPS. The system enables authenticated users to deploy curated open-source apps (Twenty CRM, Chatwoot) as isolated Docker Swarm services, accessible via unique subdomains under `*.shoalai.cloud`. A central PostgreSQL instance with schema-level isolation serves all tenants. An AI agent (Shoal_Agent) connects across a user's deployed apps via App_Connectors to answer business questions and automate workflows.

### Key Design Decisions

| Decision      | Choice                       | Rationale                                                                  |
| ------------- | ---------------------------- | -------------------------------------------------------------------------- |
| Orchestrator  | Docker Swarm (single-node)   | Lightweight, built-in to Docker, no extra memory overhead vs. K3s/K8s      |
| Reverse Proxy | Traefik v3                   | Native Docker Swarm provider, automatic Let's Encrypt, label-based routing |
| Database      | Single PostgreSQL 16         | Schema isolation conserves RAM vs. one DB per tenant                       |
| Backend API   | Node.js 20 / Express         | Fast startup, low memory footprint, strong Docker SDK support              |
| Auth          | JWT (HS256, 24h expiry)      | Stateless, no session store needed                                         |
| Storage       | Host-mounted Docker volumes  | Simple, no object store needed for MVP                                     |
| AI Layer      | Shoal_Agent + App_Connectors | Modular adapters per app, unified LLM context injection                    |

### Memory Budget

```
Total VPS RAM:              8192 MB
─────────────────────────────────────
Infrastructure Reserved:    2048 MB
  ├─ Docker Swarm daemon:    200 MB
  ├─ Traefik:                128 MB
  ├─ PostgreSQL:             512 MB
  ├─ Backend API:            256 MB
  ├─ Shoal_Agent:            512 MB
  └─ OS / headroom:         440 MB
─────────────────────────────────────
Available for Apps:         6144 MB
```

---

## Architecture

### High-Level System Architecture

```mermaid
graph TB
    subgraph Internet
        User[User Browser]
        ExtUser[External App User]
    end

    subgraph VPS["Hostinger VPS (2 vCPU / 8GB RAM)"]
        subgraph Traefik["Traefik Reverse Proxy"]
            LE[Let's Encrypt ACME]
            Router[Subdomain Router]
        end

        subgraph Platform["Platform Services"]
            API[Backend API<br/>Node.js/Express]
            Agent[Shoal_Agent<br/>LLM Orchestrator]
            DB[(PostgreSQL 16<br/>Central Database)]
        end

        subgraph Apps["User App Instances (Docker Swarm Services)"]
            App1[Twenty CRM<br/>twenty-ws1.shoalai.cloud]
            App2[Chatwoot<br/>chatwoot-ws1.shoalai.cloud]
            AppN[...]
        end

        subgraph Storage["Persistent Storage"]
            Vol1[/var/lib/shoal/volumes/<br/>workspace_id/app_name]
        end

        subgraph Connectors["App Connectors"]
            AC1[Twenty Connector]
            AC2[Chatwoot Connector]
        end
    end

    User -->|HTTPS| Traefik
    ExtUser -->|HTTPS| Traefik
    Traefik -->|dashboard.shoalai.cloud| API
    Traefik -->|{app}-{ws}.shoalai.cloud| Apps
    API -->|Docker SDK| Apps
    API --> DB
    Agent --> Connectors
    Connectors --> Apps
    Apps --> DB
    Apps --> Vol1
    Agent --> DB
    API --> Agent
```

### Component Responsibilities

| Component              | Responsibility                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| **Traefik**            | TLS termination, subdomain routing, Let's Encrypt cert provisioning, HTTP→HTTPS redirect              |
| **Backend API**        | Auth, workspace CRUD, app deployment/lifecycle orchestration, resource tracking, health endpoints     |
| **PostgreSQL**         | Stores platform metadata (users, workspaces, app instances) and tenant app data in isolated schemas   |
| **Docker Swarm**       | Schedules and manages app container services with memory limits and restart policies                  |
| **Shoal_Agent**        | Receives user prompts, resolves relevant App_Connectors, injects context, calls LLM, returns response |
| **App_Connectors**     | Standardized adapters that normalize app-specific APIs/webhooks into a unified schema for the Agent   |
| **Persistent Volumes** | Host-mounted directories for app file storage (uploads, attachments, etc.)                            |

---

## Components and Interfaces

### Sequence Diagram 1: App Deployment Flow

This diagram shows what happens when a user clicks "Install App" in the dashboard.

```mermaid
sequenceDiagram
    participant U as User (Dashboard)
    participant API as Backend API
    participant DB as PostgreSQL
    participant Swarm as Docker Swarm
    participant Traefik as Traefik
    participant Agent as Shoal_Agent

    U->>API: POST /api/workspaces/:wsId/apps {app_name: "twenty"}
    API->>API: Validate JWT & ownership
    API->>DB: Check duplicate deployment in workspace
    alt Already deployed
        API-->>U: 409 Conflict
    end
    API->>DB: Get App_Catalog entry (memory_mb)
    API->>API: Calculate available memory budget
    alt Insufficient memory
        API-->>U: 422 Resource exhaustion error
    end

    API->>DB: INSERT App_Instance (status: "deploying")
    API->>DB: CREATE TABLES in workspace schema for app

    alt DB table creation fails
        API->>DB: ROLLBACK schema changes
        API->>DB: DELETE App_Instance record
        API-->>U: 500 Database setup failure
    end

    API->>Swarm: docker service create --memory={limit}MB<br/>--mount /var/lib/shoal/volumes/{ws_id}/{app}<br/>--label traefik.http.routers...

    alt Service creation fails
        API->>DB: ROLLBACK (drop tables, delete record)
        API-->>U: 500 Orchestrator failure
    end

    API->>Swarm: Poll service status (max 120s)

    alt Timeout (120s)
        API->>Swarm: docker service rm
        API->>DB: ROLLBACK all
        API-->>U: 504 Deployment timeout
    end

    Swarm-->>Traefik: Service labels detected → route registered
    Traefik->>Traefik: Provision Let's Encrypt cert for {app}-{ws}.shoalai.cloud

    API->>DB: UPDATE App_Instance (status: "running", url)
    API->>Agent: Register App_Connector for {app} in workspace
    Agent->>DB: Store connector credentials & config
    API-->>U: 201 Created {status: "running", url: "https://twenty-ws1.shoalai.cloud"}
```

### Sequence Diagram 2: Traefik Routing (External User Request)

This diagram shows how Traefik routes incoming traffic to the correct app container.

```mermaid
sequenceDiagram
    participant Client as External User
    participant DNS as DNS (*.shoalai.cloud)
    participant Traefik as Traefik Reverse Proxy
    participant Swarm as Docker Swarm
    participant App as App Container

    Client->>DNS: Resolve twenty-ws1.shoalai.cloud
    DNS-->>Client: VPS IP (A record)
    Client->>Traefik: HTTPS request to twenty-ws1.shoalai.cloud

    Traefik->>Traefik: Match Host rule: twenty-ws1.shoalai.cloud
    Traefik->>Traefik: Verify TLS cert (auto-provisioned via ACME)

    alt Subdomain not registered
        Traefik-->>Client: 404 Not Found
    end

    alt Service has 0 replicas (stopped)
        Traefik-->>Client: 503 Service Unavailable
    end

    Traefik->>Swarm: Route to service (Docker Swarm load balancer)
    Swarm->>App: Forward request to container

    alt Container timeout (>30s)
        Traefik-->>Client: 504 Gateway Timeout
    end

    App-->>Traefik: HTTP Response
    Traefik-->>Client: HTTPS Response (TLS terminated)
```

### Sequence Diagram 3: AI Agent Prompt Execution

This diagram shows how a user prompt flows through the Shoal_Agent and App_Connectors.

```mermaid
sequenceDiagram
    participant U as User (Dashboard)
    participant API as Backend API
    participant Agent as Shoal_Agent
    participant DB as PostgreSQL
    participant AC as App_Connectors
    participant LLM as LLM Provider

    U->>API: POST /api/workspaces/:wsId/agent/prompt {message: "Show my recent deals"}
    API->>API: Validate JWT & workspace ownership
    API->>DB: Check AI credit budget for workspace

    alt Budget exceeded
        API-->>U: 429 Daily credit limit exceeded
    end

    API->>Agent: Forward prompt with workspace context
    Agent->>DB: Get active App_Instances for workspace
    Agent->>Agent: Determine relevant connectors for prompt

    loop For each relevant App_Connector
        Agent->>AC: Fetch context (e.g., GET /api/deals?limit=50)
        alt App is stopped
            AC-->>Agent: Error: app not running
            Agent->>Agent: Note: app unavailable
        else App is running
            AC-->>Agent: Normalized data payload
        end
    end

    Agent->>Agent: Build LLM context window<br/>(system prompt + app schemas + fetched data + user message)
    Agent->>LLM: Send completion request
    LLM-->>Agent: Generated response

    Agent->>DB: Deduct credits from workspace budget
    Agent->>DB: Log prompt + response for audit
    Agent-->>API: {response, sources: ["twenty"], tokens_used: 1250}
    API-->>U: 200 OK {message: "Here are your recent deals...", sources: [...]}
```

### Component Interaction Patterns

1. **Label-Based Service Discovery**: Traefik discovers app services via Docker Swarm labels. No manual route registration API calls needed — deploying a service with the correct labels auto-registers the route.

2. **Polling-Based Health Checks**: The Backend API polls Docker Swarm for service readiness during deployment (max 120s). Post-deployment, the `/health` endpoint queries Swarm for live container stats.

3. **Connector Registry Pattern**: Each App_Connector is registered with the Shoal_Agent at deploy time. Connectors expose a uniform interface: `getSchema()`, `query(params)`, `getRecentEvents(since)`.

4. **Transactional Deployment**: App deployment is an all-or-nothing operation. Failure at any step triggers rollback of all prior steps (DB records, schemas, Swarm services).

---

## Data Models

### Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| Workspace : owns
    Workspace ||--o{ AppInstance : contains
    AppCatalog ||--o{ AppInstance : "template for"
    Workspace ||--o{ AppConnector : has
    AppInstance ||--o| AppConnector : "exposes"

    User {
        uuid id PK
        string email UK
        string password_hash
        timestamp created_at
        timestamp updated_at
    }

    Workspace {
        uuid id PK
        uuid user_id FK
        string slug UK
        string db_schema_name
        string db_role_name
        timestamp created_at
        timestamp updated_at
    }

    AppInstance {
        uuid id PK
        uuid workspace_id FK
        string app_name FK
        string status
        string subdomain_url
        string swarm_service_id
        int memory_limit_mb
        string volume_path
        timestamp deployed_at
        timestamp updated_at
    }

    AppCatalog {
        string app_name PK
        string description
        int memory_mb
        string docker_image
        string image_tag
        json default_env
        json required_ports
    }

    AppConnector {
        uuid id PK
        uuid workspace_id FK
        uuid app_instance_id FK
        string connector_type
        json credentials
        string base_url
        string status
        timestamp registered_at
    }
```

### Model Details

#### User

| Field         | Type         | Constraints             | Description             |
| ------------- | ------------ | ----------------------- | ----------------------- |
| id            | UUID         | PK, auto-generated      | Unique user identifier  |
| email         | VARCHAR(255) | UNIQUE, NOT NULL        | User's email address    |
| password_hash | VARCHAR(255) | NOT NULL                | bcrypt hash of password |
| created_at    | TIMESTAMP    | NOT NULL, DEFAULT NOW() | Account creation time   |
| updated_at    | TIMESTAMP    | NOT NULL                | Last modification time  |

#### Workspace

| Field          | Type        | Constraints             | Description                                |
| -------------- | ----------- | ----------------------- | ------------------------------------------ |
| id             | UUID        | PK, auto-generated      | Unique workspace identifier                |
| user_id        | UUID        | FK → User.id, UNIQUE    | Owning user (1 workspace per user)         |
| slug           | VARCHAR(63) | UNIQUE, NOT NULL        | URL-safe workspace identifier              |
| db_schema_name | VARCHAR(63) | UNIQUE, NOT NULL        | PostgreSQL schema name (e.g., `ws_{slug}`) |
| db_role_name   | VARCHAR(63) | UNIQUE, NOT NULL        | PostgreSQL role for schema access          |
| created_at     | TIMESTAMP   | NOT NULL, DEFAULT NOW() | Creation timestamp                         |
| updated_at     | TIMESTAMP   | NOT NULL                | Last modification time                     |

#### AppInstance

| Field            | Type         | Constraints                        | Description                                                 |
| ---------------- | ------------ | ---------------------------------- | ----------------------------------------------------------- |
| id               | UUID         | PK, auto-generated                 | Unique instance identifier                                  |
| workspace_id     | UUID         | FK → Workspace.id, NOT NULL        | Parent workspace                                            |
| app_name         | VARCHAR(100) | FK → AppCatalog.app_name, NOT NULL | App type from catalog                                       |
| status           | ENUM         | NOT NULL                           | One of: deploying, running, stopped, error, removal-pending |
| subdomain_url    | VARCHAR(255) | UNIQUE                             | Full URL (e.g., `https://twenty-ws1.shoalai.cloud`)         |
| swarm_service_id | VARCHAR(255) |                                    | Docker Swarm service ID                                     |
| memory_limit_mb  | INT          | NOT NULL                           | Memory limit applied to container                           |
| volume_path      | VARCHAR(500) | NOT NULL                           | Host path for persistent storage                            |
| deployed_at      | TIMESTAMP    |                                    | Successful deployment timestamp                             |
| updated_at       | TIMESTAMP    | NOT NULL                           | Last state change                                           |

**Unique constraint**: `(workspace_id, app_name)` — prevents duplicate apps per workspace.

#### AppCatalog

| Field          | Type         | Constraints                | Description                   |
| -------------- | ------------ | -------------------------- | ----------------------------- |
| app_name       | VARCHAR(100) | PK                         | Unique app identifier         |
| description    | VARCHAR(200) | NOT NULL                   | User-facing description       |
| memory_mb      | INT          | NOT NULL, > 0              | Memory budget per instance    |
| docker_image   | VARCHAR(255) | NOT NULL                   | Docker image reference        |
| image_tag      | VARCHAR(100) | NOT NULL, DEFAULT 'latest' | Image version tag             |
| default_env    | JSONB        |                            | Default environment variables |
| required_ports | JSONB        |                            | Container port mappings       |

#### AppConnector

| Field           | Type         | Constraints                 | Description                                      |
| --------------- | ------------ | --------------------------- | ------------------------------------------------ |
| id              | UUID         | PK, auto-generated          | Unique connector identifier                      |
| workspace_id    | UUID         | FK → Workspace.id, NOT NULL | Owning workspace                                 |
| app_instance_id | UUID         | FK → AppInstance.id, UNIQUE | Associated app instance                          |
| connector_type  | VARCHAR(100) | NOT NULL                    | Type identifier (e.g., "twenty", "chatwoot")     |
| credentials     | JSONB        | NOT NULL                    | Encrypted API keys/tokens for app access         |
| base_url        | VARCHAR(255) | NOT NULL                    | Internal service URL for connector communication |
| status          | ENUM         | NOT NULL                    | One of: active, inactive, error                  |
| registered_at   | TIMESTAMP    | NOT NULL, DEFAULT NOW()     | Registration timestamp                           |

### API Endpoint Design

#### Authentication

| Method | Path                 | Description                     |
| ------ | -------------------- | ------------------------------- |
| POST   | `/api/auth/register` | Create user account, return JWT |
| POST   | `/api/auth/login`    | Authenticate, return JWT        |

#### Workspaces

| Method | Path                  | Description                       |
| ------ | --------------------- | --------------------------------- |
| POST   | `/api/workspaces`     | Create workspace (max 1 per user) |
| GET    | `/api/workspaces/:id` | Get workspace details             |

#### App Catalog

| Method | Path           | Description                          |
| ------ | -------------- | ------------------------------------ |
| GET    | `/api/catalog` | List available apps with memory info |

#### App Instances

| Method | Path                                        | Description                   |
| ------ | ------------------------------------------- | ----------------------------- |
| POST   | `/api/workspaces/:wsId/apps`                | Deploy an app                 |
| GET    | `/api/workspaces/:wsId/apps`                | List deployed apps            |
| GET    | `/api/workspaces/:wsId/apps/:appId`         | Get app instance details      |
| POST   | `/api/workspaces/:wsId/apps/:appId/stop`    | Stop an app                   |
| POST   | `/api/workspaces/:wsId/apps/:appId/restart` | Restart an app                |
| GET    | `/api/workspaces/:wsId/apps/:appId/logs`    | Get app logs (last 200 lines) |
| DELETE | `/api/workspaces/:wsId/apps/:appId`         | Uninstall an app              |

#### AI Agent

| Method | Path                                 | Description                |
| ------ | ------------------------------------ | -------------------------- |
| POST   | `/api/workspaces/:wsId/agent/prompt` | Send prompt to Shoal_Agent |

#### Platform Health

| Method | Path          | Description                    |
| ------ | ------------- | ------------------------------ |
| GET    | `/api/health` | Platform health + memory stats |

### Memory Allocation Strategy

```mermaid
graph LR
    subgraph Total["Total VPS RAM: 8192 MB"]
        subgraph Infra["Infrastructure Reserved: 2048 MB"]
            A[Swarm 200MB]
            B[Traefik 128MB]
            C[PostgreSQL 512MB]
            D[API 256MB]
            E[Agent 512MB]
            F[OS 440MB]
        end
        subgraph AppBudget["App Budget: 6144 MB"]
            G[Twenty CRM<br/>~1024MB]
            H[Chatwoot<br/>~1536MB]
            I[Remaining<br/>Available]
        end
    end
```

**Allocation Rules:**

1. Infrastructure is statically reserved (2048 MB) — never available for apps.
2. Each app deployment deducts its `memory_mb` catalog value from the app budget.
3. Before deployment: `available = 6144 - SUM(running app memory limits)`.
4. If `available < requested_app.memory_mb`, deployment is rejected.
5. Docker Swarm enforces hard memory limits via `--memory` flag — OOM-killed containers are marked as `error` status.
6. The 90% VPS threshold (7372 MB) acts as a secondary safety valve — if the OS reports actual usage above this, all deployments are blocked regardless of the tracked budget.

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Auth round-trip produces valid JWT

_For any_ valid email (well-formed) and password (≥8 characters), registering an account and then logging in with the same credentials SHALL return a signed JWT whose `exp` claim is exactly 24 hours after `iat`, and whose `userId` matches the registered user.

**Validates: Requirements 1.1, 1.2**

### Property 2: Invalid registration input rejection

_For any_ registration request containing a malformed email (fails RFC 5322 basic check), or a password shorter than 8 characters, or an email already present in the database, the Backend_API SHALL return a 400 (or 409 for duplicate) status code with a message identifying the specific validation failure.

**Validates: Requirements 1.3**

### Property 3: Login error message uniformity

_For any_ login attempt with incorrect credentials — whether the email does not exist or the password is wrong — the Backend_API SHALL return an identical 401 response body that does not reveal which field was incorrect.

**Validates: Requirements 1.4**

### Property 4: Token gate on protected endpoints

_For any_ HTTP request to a protected endpoint (any endpoint except `/auth/register`, `/auth/login`, `/health`) that carries no token, an expired token, or a malformed token, the Backend_API SHALL return a 401 Unauthorized response.

**Validates: Requirements 1.5, 1.6**

### Property 5: Workspace slug format invariant

_For any_ workspace created by the system, its slug SHALL be between 3 and 63 characters, match the pattern `^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$`, and be unique across all workspaces.

**Validates: Requirements 2.2**

### Property 6: Workspace creation rollback on failure

_For any_ failure injected at any step of workspace creation (DB schema creation, role creation, record insertion), after the error is returned, no workspace record, database schema, or role associated with that request SHALL exist in the system.

**Validates: Requirements 2.4**

### Property 7: Catalog entry format invariant

_For any_ entry returned by the catalog endpoint, the entry SHALL contain a non-empty `name`, a `description` of at most 200 characters, and a `memory_limit_mb` that is a positive integer.

**Validates: Requirements 3.1**

### Property 8: Memory limit propagation to Docker service

_For any_ app deployment, the memory limit applied to the Docker Swarm service SHALL equal the `memory_limit_mb` value from the app's catalog entry, converted to bytes (× 1024 × 1024).

**Validates: Requirements 4.4**

### Property 9: Memory budget enforcement

_For any_ deployment request where the requested app's `memory_limit_mb` plus the sum of all currently allocated app memory exceeds 6144 MB (or total VPS usage exceeds 90% of 8192 MB), the Backend_API SHALL reject the request with a capacity-exceeded error indicating current usage and available headroom.

**Validates: Requirements 4.5, 8.1, 8.2, 8.3**

### Property 10: No duplicate app deployments per workspace

_For any_ workspace that already has an App_Instance deployed with a given `app_slug`, a subsequent deployment request for the same `app_slug` in the same workspace SHALL be rejected.

**Validates: Requirements 4.7**

### Property 11: Deployment cleanup on failure

_For any_ deployment that fails after a Docker Swarm service has been created (container crash, health check failure, subdomain error), the Backend_API SHALL remove the partially-created service and database tables, leaving no orphaned resources.

**Validates: Requirements 4.8**

### Property 12: Unknown app rejection

_For any_ deployment request with an `app_slug` that does not exist in the app catalog, the Backend_API SHALL reject the request with a "not supported" error and a 400 status code.

**Validates: Requirements 4.9**

### Property 13: Stop scales service to zero

_For any_ running App_Instance, when a stop command is issued, the Docker Swarm service SHALL be scaled to zero replicas and the instance status SHALL be updated to "stopped".

**Validates: Requirements 5.1**

### Property 14: Restart from stopped scales to one

_For any_ stopped App_Instance, when a restart command is issued, the Docker Swarm service SHALL be scaled to one replica and the instance status SHALL be updated to "running".

**Validates: Requirements 5.3**

### Property 15: Status response format invariant

_For any_ App_Instance status query, the response SHALL contain a `status` field with value in `{running, stopped, error}` and a `memoryUsageMb` field that is a non-negative number.

**Validates: Requirements 5.4**

### Property 16: State preservation on orchestrator failure

_For any_ lifecycle command (stop, restart) where the Docker Swarm API returns an error, the App_Instance's status in the database SHALL remain unchanged from its value before the command was attempted.

**Validates: Requirements 5.5**

### Property 17: Workspace ownership enforcement

_For any_ user attempting to manage (stop, restart, view, uninstall) an App_Instance that belongs to a different user's workspace, the Backend_API SHALL reject the request with a 403 Forbidden response.

**Validates: Requirements 5.7, 9.6**

### Property 18: Log truncation

_For any_ log output retrieved from the Orchestrator, the response returned to the user SHALL contain at most 200 lines and at most 50 KB of data.

**Validates: Requirements 5.9**

### Property 19: Database table rollback on creation failure

_For any_ failure during app table creation within a workspace schema, all partially-created database objects within that schema for that deployment SHALL be rolled back, and the deployment SHALL be aborted.

**Validates: Requirements 7.3**

### Property 20: Schema role isolation

_For any_ workspace, its generated database role SHALL have privileges restricted to only that workspace's schema. Queries from that role targeting any other schema SHALL be denied by PostgreSQL.

**Validates: Requirements 7.4**

### Property 21: OOM event triggers reclamation

_For any_ App_Instance terminated by the Orchestrator for exceeding its memory limit, the Backend_API SHALL update the instance status to "error" and release its `memory_limit_mb` from the tracked budget, making that capacity available for new deployments.

**Validates: Requirements 8.5**

### Property 22: Uninstall partial failure marks removal-pending

_For any_ uninstallation that fails at any cleanup step (service removal, route removal, table drop, or volume archival), the App_Instance SHALL be marked with status "removal-pending" and the error response SHALL indicate which step failed.

**Validates: Requirements 9.4**

### Property 23: Uninstall frees memory budget

_For any_ successful uninstallation of an App_Instance with `memory_limit_mb = X`, the system's available memory budget SHALL increase by exactly X megabytes.

**Validates: Requirements 9.5**

### Property 24: Agent tenant isolation

_For any_ Shoal_Agent query executed on behalf of a user, the agent SHALL only access App_Connectors registered to that user's workspace. Data from connectors belonging to other workspaces SHALL never appear in the response.

**Validates: Requirements 10.2**

### Property 25: Context injection covers all running apps

_For any_ user prompt submitted to the Shoal_Agent in a workspace with N running App_Instances, the system SHALL fetch context from exactly those N App_Connectors and inject them into the LLM context window.

**Validates: Requirements 10.3**

### Property 26: Credit budget enforcement

_For any_ workspace where `used_today >= daily_limit` in the AI credits table, agent prompt requests SHALL be rejected with a budget-exceeded error.

**Validates: Requirements 10.5**

## Error Handling

### Error Response Format

All API errors use a consistent JSON structure:

```json
{
  "error": {
    "code": "RESOURCE_EXHAUSTED",
    "message": "Insufficient memory to deploy twenty (requires 1024 MB, available: 512 MB)",
    "details": {}
  }
}
```

### Error Codes

| Code                                | HTTP Status | Scenario                                                       |
| ----------------------------------- | ----------- | -------------------------------------------------------------- |
| `VALIDATION_ERROR`                  | 400         | Invalid input (email format, password length, bad slug)        |
| `UNAUTHORIZED`                      | 401         | Missing/expired/malformed JWT                                  |
| `FORBIDDEN`                         | 403         | Accessing another user's workspace/app                         |
| `NOT_FOUND`                         | 404         | Workspace or app instance doesn't exist                        |
| `CONFLICT`                          | 409         | Duplicate email, duplicate workspace, duplicate app deployment |
| `RESOURCE_EXHAUSTED`                | 409         | Memory budget exceeded                                         |
| `DEPLOYMENT_TIMEOUT`                | 504         | App didn't start within 120s                                   |
| `DEPLOYMENT_FAILED`                 | 500         | Container failed to start or health check failed               |
| `DATABASE_ERROR`                    | 500         | Schema/table creation failure                                  |
| `ORCHESTRATOR_ERROR`                | 502         | Docker Swarm API unreachable or returned error                 |
| `CATALOG_UNAVAILABLE`               | 503         | Catalog data cannot be loaded                                  |
| `RESOURCE_VERIFICATION_UNAVAILABLE` | 503         | Cannot query memory from orchestrator                          |

### Rollback Strategy

The system uses a **compensating transaction** pattern for multi-step operations:

```typescript
// Deployment rollback chain (reverse order)
const rollbackSteps = [
  () => connectorService.deregister(workspaceId, appSlug),
  () => dockerOrchestrator.removeService(serviceId),
  () => databaseService.dropAppTables(workspaceId, appSlug),
  () => appInstanceRepository.delete(instanceId),
];

// Execute rollback from the step that failed, backwards
for (let i = failedStepIndex - 1; i >= 0; i--) {
  try {
    await rollbackSteps[i]();
  } catch (rollbackError) {
    logger.error("Rollback step failed", { step: i, error: rollbackError });
    // Continue rollback despite individual step failures
  }
}
```

### Circuit Breaker for Docker API

When Docker Swarm becomes unresponsive:

1. After 3 consecutive failures within 60s, enter OPEN state
2. Reject all deployment/lifecycle requests immediately (RESOURCE_VERIFICATION_UNAVAILABLE)
3. After 30s, allow one probe request (HALF-OPEN)
4. On success, return to CLOSED state
5. On failure, return to OPEN for another 30s

### OOM Event Handling

Docker emits events when a container is killed for exceeding memory limits. The Backend_API subscribes to Docker events:

```typescript
// Listen for OOM kills
docker.getEvents({ filters: { event: ["oom"] } }, (err, stream) => {
  stream.on("data", (event) => {
    const serviceId = extractServiceId(event);
    memoryService.handleOomKill(serviceId);
  });
});
```

## Testing Strategy

### Unit Tests (Jest)

Unit tests cover pure business logic with mocked dependencies:

- **AuthService**: Token generation/verification, password hashing, validation rules
- **MemoryService**: Budget calculations, allocation/release, threshold checks
- **Slug generation**: Format validation, uniqueness logic
- **Log truncation**: Line count limiting, byte size limiting
- **Catalog validation**: Entry format checks, memory estimate validation
- **Error formatting**: Consistent error response structure

### Property-Based Tests (fast-check)

The project uses [fast-check](https://github.com/dubzzz/fast-check) for property-based testing with a minimum of 100 iterations per property.

Each property test is tagged with:

```typescript
// Feature: shoalai-mvp-backend, Property 9: Memory budget enforcement
```

Key properties to implement as PBT:

| Property                    | Generator Strategy                                                          |
| --------------------------- | --------------------------------------------------------------------------- |
| P1: Auth round-trip         | Random valid emails + passwords ≥8 chars                                    |
| P2: Invalid input rejection | Arbitrary strings for email (missing @, no domain); passwords 0-7 chars     |
| P4: Token gate              | Random protected paths × {no token, expired token, garbage string}          |
| P5: Slug format             | Generated workspace slugs verified against regex                            |
| P7: Catalog format          | Random catalog entries verified for field constraints                       |
| P9: Memory budget           | Random arrays of app memory limits, verify sum-based rejection logic        |
| P10: No duplicates          | Random (workspace, appSlug) pairs, second deploy always fails               |
| P13/14: Stop/Restart        | Random app instance states, verify transitions                              |
| P16: State preservation     | Random lifecycle commands with injected orchestrator failures               |
| P17: Workspace ownership    | Random user×workspace permutations, verify rejection for non-owners         |
| P18: Log truncation         | Random strings of varying size, verify truncation bounds                    |
| P23: Uninstall frees memory | Random app sizes, verify budget arithmetic                                  |
| P26: Credit enforcement     | Random (used_today, daily_limit) pairs, verify rejection when used >= limit |

### Integration Tests (Jest + Testcontainers)

Integration tests use Testcontainers to spin up:

- PostgreSQL container (schema creation, role isolation, table management)
- Docker-in-Docker for Swarm operations (service create/remove/scale)

Key integration scenarios:

- Full deployment pipeline: create workspace → deploy app → verify service + schema + route
- Uninstall pipeline: deploy → uninstall → verify cleanup + backup
- Workspace deletion: verify schema drop + role revocation + connection termination

### End-to-End Tests

E2E tests run against the full stack on a test VPS:

- Register → Login → Create Workspace → Deploy App → Access via subdomain → Stop → Restart → Uninstall
- Verify TLS certificate provisioning
- Verify 503 on stopped apps, 404 on unknown subdomains

### Test Configuration

```json
{
  "jest": {
    "projects": [
      {
        "displayName": "unit",
        "testMatch": ["<rootDir>/tests/unit/**/*.test.ts"]
      },
      {
        "displayName": "property",
        "testMatch": ["<rootDir>/tests/property/**/*.test.ts"]
      },
      {
        "displayName": "integration",
        "testMatch": ["<rootDir>/tests/integration/**/*.test.ts"]
      }
    ]
  }
}
```

### Coverage Targets

- Unit + Property tests: ≥85% line coverage on service layer
- Integration tests: all 10 requirements have at least one integration scenario
- Property tests: all 26 correctness properties implemented with ≥100 iterations each

