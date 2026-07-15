# Implementation Plan: ShoalAI MVP Backend

## Overview

This plan implements the ShoalAI PaaS backend on a single 2 vCPU / 8GB RAM VPS using Docker Swarm, Traefik v3, PostgreSQL 16, and Node.js 20 / Express with TypeScript. Tasks are sequenced so each builds on the previous, starting with infrastructure scaffolding, then core auth and workspace logic, followed by app deployment/lifecycle, resource management, AI agent layer, and property-based tests.

## Tasks

- [x] 1. Project scaffolding and core infrastructure
  - [x] 1.1 Initialize Node.js/TypeScript project structure
    - Create directory layout: `src/`, `src/routes/`, `src/services/`, `src/models/`, `src/middleware/`, `src/config/`, `src/utils/`, `tests/unit/`, `tests/property/`, `tests/integration/`
    - Initialize `package.json` with Express, TypeScript, Jest, fast-check, dockerode, pg, bcrypt, jsonwebtoken dependencies
    - Create `tsconfig.json` with strict mode, ES2022 target, Node module resolution
    - Create `Dockerfile` for the Backend API (Node.js 20 Alpine, multi-stage build, 256MB memory limit)
    - Create `.env.example` with all required environment variables
    - _Requirements: 8.1_

  - [x] 1.2 Set up database connection and migration framework
    - Create `src/config/database.ts` with PostgreSQL connection pool (using `pg` library)
    - Create `src/config/env.ts` for environment variable validation and loading
    - Set up a migrations directory (`migrations/`) with a migration runner utility
    - Create initial migration: platform schema with `users`, `workspaces`, `app_instances`, `app_catalog`, `app_connectors` tables matching the data model in the design
    - Seed `app_catalog` table with Twenty CRM (1024 MB) and Chatwoot (1536 MB) entries
    - _Requirements: 7.1, 7.2, 3.2_

  - [x] 1.3 Create Express application entry point and middleware stack
    - Create `src/app.ts` with Express app setup, JSON body parser, CORS, error handler
    - Create `src/server.ts` entry point that starts the HTTP server
    - Create `src/middleware/errorHandler.ts` implementing the consistent error JSON format from the design
    - Create `src/utils/errors.ts` with custom error classes for each error code (VALIDATION_ERROR, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, RESOURCE_EXHAUSTED, etc.)
    - _Requirements: 1.5, 1.6_

  - [x] 1.4 Create Docker Compose and Swarm stack configuration files
    - Create `docker-compose.yml` for local development (API, PostgreSQL, Traefik)
    - Create `docker-stack.yml` for production Docker Swarm deployment with memory limits, Traefik labels, and network configuration
    - Configure Traefik v3 with Docker Swarm provider, Let's Encrypt ACME (DNS challenge for `*.shoalai.cloud`), HTTP→HTTPS redirect, and 30s proxy timeout
    - Configure PostgreSQL 16 service with 512MB memory limit and volume mount
    - _Requirements: 6.1, 6.2, 6.5, 6.7, 8.1_

- [x] 2. Authentication system
  - [x] 2.1 Implement user registration endpoint
    - Create `src/services/authService.ts` with `register(email, password)` method
    - Validate email format (RFC 5322 basic), password length (≥8 chars), check for duplicate email
    - Hash password with bcrypt (cost factor 12)
    - Insert user record and return signed JWT (HS256, 24h expiry, userId in payload)
    - Create `src/routes/auth.ts` with `POST /api/auth/register` route
    - Return appropriate error codes: 400 for validation, 409 for duplicate email
    - _Requirements: 1.1, 1.3_

  - [x] 2.2 Implement user login endpoint
    - Add `login(email, password)` method to `authService.ts`
    - Verify credentials against stored hash, return generic 401 on failure (no field-specific hints)
    - Return signed JWT on success with same structure as registration
    - Create `POST /api/auth/login` route in `src/routes/auth.ts`
    - _Requirements: 1.2, 1.4_

  - [x] 2.3 Implement JWT authentication middleware
    - Create `src/middleware/authenticate.ts` that extracts and verifies JWT from Authorization header
    - Return 401 for missing, expired, or malformed tokens
    - Attach `userId` to request object on successful verification
    - Apply middleware to all routes except `/api/auth/register`, `/api/auth/login`, and `/api/health`
    - _Requirements: 1.5, 1.6_

  - [x] 2.4 Write property tests for authentication (Properties 1–4)
    - **Property 1: Auth round-trip produces valid JWT** — Generate random valid emails and passwords ≥8 chars, verify registration→login returns JWT with correct `exp` (24h) and matching `userId`
    - **Property 2: Invalid registration input rejection** — Generate malformed emails, short passwords, and duplicate emails; verify 400/409 responses with specific messages
    - **Property 3: Login error message uniformity** — Generate invalid credentials (wrong email, wrong password); verify identical 401 response bodies
    - **Property 4: Token gate on protected endpoints** — Generate requests to protected paths with no token / expired token / garbage token; verify 401 responses
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Workspace provisioning
  - [x] 4.1 Implement workspace creation endpoint
    - Create `src/services/workspaceService.ts` with `createWorkspace(userId, slug)` method
    - Validate slug format: 3–63 chars, `^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$`, unique across workspaces
    - Enforce one-workspace-per-user limit (check existing workspace for user)
    - Create workspace record, then create PostgreSQL schema (`ws_{slug}`) and dedicated role with schema-only privileges
    - Implement compensating rollback: if any step fails, undo all prior steps (drop schema, revoke role, delete record)
    - Create `src/routes/workspaces.ts` with `POST /api/workspaces` route
    - Return workspace id, slug, and created_at timestamp
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 4.2 Implement workspace retrieval endpoint
    - Add `GET /api/workspaces/:id` route
    - Verify requesting user owns the workspace (return 403 otherwise)
    - Return workspace details including slug, schema name, and creation timestamp
    - _Requirements: 2.1_

  - [x] 4.3 Implement database schema isolation service
    - Create `src/services/databaseService.ts` with methods: `createSchema(schemaName)`, `createRole(roleName, schemaName)`, `dropSchema(schemaName)`, `revokeRole(roleName)`
    - Set max 10 connections per schema-scoped role via `ALTER ROLE ... CONNECTION LIMIT 10`
    - Implement `createAppTables(schemaName, appName)` for app-specific table creation within workspace schema
    - Implement `dropAppTables(schemaName, appName)` for cleanup
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [x] 4.4 Write property tests for workspace (Properties 5–6)
    - **Property 5: Workspace slug format invariant** — Generate random strings, verify accepted slugs match regex `^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$` and are 3–63 chars
    - **Property 6: Workspace creation rollback on failure** — Inject failures at each creation step, verify no orphaned records, schemas, or roles exist after error
    - **Validates: Requirements 2.2, 2.4**

- [x] 5. App catalog and resource management
  - [x] 5.1 Implement app catalog endpoint
    - Create `src/services/catalogService.ts` with `getCatalog()` method
    - Create `GET /api/catalog` route returning app name, description (≤200 chars), memory_mb, plus available remaining memory budget
    - Handle catalog load failures with 503 CATALOG_UNAVAILABLE error
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [x] 5.2 Implement memory management service
    - Create `src/services/memoryService.ts` with methods:
      - `getAvailableBudget()`: returns `6144 - SUM(running app memory limits)`
      - `canDeploy(memoryMb)`: checks if budget allows deployment
      - `allocate(instanceId, memoryMb)`: tracks allocation
      - `release(instanceId)`: frees allocated memory
      - `checkVpsThreshold()`: queries Docker for actual usage, blocks if >90% of 8192 MB
    - Integrate with Docker stats API for real-time VPS memory reporting
    - Return RESOURCE_VERIFICATION_UNAVAILABLE when Docker API unreachable
    - _Requirements: 8.1, 8.2, 8.3, 8.7_

  - [x] 5.3 Implement platform health endpoint
    - Create `GET /api/health` route (no auth required)
    - Return: infrastructure memory reservation (2048 MB), total allocated to apps, available remaining capacity, number of running instances
    - _Requirements: 8.6_

  - [x] 5.4 Write property tests for catalog and memory (Properties 7, 9)
    - **Property 7: Catalog entry format invariant** — Generate random catalog entries, verify non-empty name, description ≤200 chars, memory_mb > 0
    - **Property 9: Memory budget enforcement** — Generate random arrays of app memory limits, verify sum-based rejection when total exceeds 6144 MB or VPS > 90%
    - **Validates: Requirements 3.1, 4.5, 8.1, 8.2, 8.3**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. App deployment pipeline
  - [x] 7.1 Implement Docker orchestrator service
    - Create `src/services/orchestratorService.ts` using `dockerode` library
    - Implement `createService(config)`: creates Docker Swarm service with memory limit, volume mount, Traefik labels, environment variables, and restart policy
    - Implement `removeService(serviceId)`: removes a Swarm service
    - Implement `scaleService(serviceId, replicas)`: scales replicas (0 for stop, 1 for start)
    - Implement `getServiceStatus(serviceId)`: returns running/stopped/error state and memory usage
    - Implement `getServiceLogs(serviceId, lines, maxBytes)`: fetches stdout/stderr logs
    - Implement circuit breaker: after 3 consecutive failures in 60s → OPEN state, reject requests for 30s, then HALF-OPEN probe
    - _Requirements: 4.1, 4.4, 5.1, 5.2, 5.3, 5.4, 5.8_

  - [x] 7.2 Implement app deployment endpoint
    - Create `src/services/deploymentService.ts` with `deployApp(workspaceId, appName)` method
    - Validation: verify app exists in catalog (400 if not), check no duplicate deployment in workspace (409), check memory budget (422 RESOURCE_EXHAUSTED)
    - Insert AppInstance record with status "deploying"
    - Create app tables in workspace schema
    - Create Docker Swarm service with:
      - Memory limit from catalog entry
      - Volume mount at `/var/lib/shoal/volumes/{workspace_id}/{app_name}`
      - Traefik labels for subdomain routing: `{app_name}-{workspace_slug}.shoalai.cloud`
      - Environment variables for PostgreSQL connection (workspace schema credentials)
    - Poll service status (max 120s timeout)
    - On success: update status to "running", register App_Connector, return subdomain URL
    - On failure: execute rollback chain (remove service, drop tables, delete record)
    - On timeout (120s): remove service, rollback all, return 504
    - Create `POST /api/workspaces/:wsId/apps` route
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11_

  - [x] 7.3 Implement workspace ownership middleware
    - Create `src/middleware/workspaceOwnership.ts` that verifies the authenticated user owns the workspace referenced in `:wsId` param
    - Return 403 FORBIDDEN if user does not own the workspace
    - Apply to all `/api/workspaces/:wsId/*` routes
    - _Requirements: 5.7, 9.6_

  - [x] 7.4 Write property tests for deployment (Properties 8, 10, 11, 12)
    - **Property 8: Memory limit propagation** — For any deployment, verify Docker service memory limit equals catalog `memory_mb × 1024 × 1024`
    - **Property 10: No duplicate apps per workspace** — Deploy same app twice in same workspace, verify second is rejected
    - **Property 11: Deployment cleanup on failure** — Inject failures after service creation, verify no orphaned resources remain
    - **Property 12: Unknown app rejection** — Generate random app slugs not in catalog, verify 400 rejection
    - **Validates: Requirements 4.4, 4.7, 4.8, 4.9**

- [x] 8. App lifecycle management
  - [x] 8.1 Implement stop, restart, and status endpoints
    - Create `src/services/lifecycleService.ts` with `stopApp(instanceId)`, `restartApp(instanceId)`, `getStatus(instanceId)` methods
    - Stop: scale service to 0 replicas, update status to "stopped"; if already stopped, return success without calling orchestrator
    - Restart (running): restart service, retain "running" status after completion
    - Restart (stopped): scale to 1 replica, update status to "running"
    - Status: query orchestrator for current state (running/stopped/error) and memory usage in MB
    - On orchestrator failure: preserve previous state unchanged, return error
    - Create routes: `POST .../apps/:appId/stop`, `POST .../apps/:appId/restart`, `GET .../apps/:appId`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x] 8.2 Implement app logs endpoint
    - Add `GET /api/workspaces/:wsId/apps/:appId/logs` route
    - Fetch stdout/stderr from Docker Swarm service logs via orchestrator service
    - Truncate to most recent 200 lines or 50KB (whichever is smaller)
    - Ensure no cross-workspace data leakage (ownership middleware already applied)
    - _Requirements: 5.8, 5.9_

  - [x] 8.3 Implement Docker event listener for OOM kills
    - Create `src/services/eventListener.ts` that subscribes to Docker events filtered by `oom` type
    - On OOM event: identify affected AppInstance by service ID, update status to "error", call `memoryService.release()` to reclaim budget
    - Start event listener on application boot
    - _Requirements: 8.4, 8.5_

  - [x] 8.4 Write property tests for lifecycle (Properties 13–18, 21)
    - **Property 13: Stop scales to zero** — Verify stop command results in 0 replicas and "stopped" status
    - **Property 14: Restart from stopped scales to one** — Verify restart on stopped app results in 1 replica and "running" status
    - **Property 15: Status response format** — Verify response contains valid status enum and non-negative memoryUsageMb
    - **Property 16: State preservation on failure** — Inject orchestrator errors, verify DB status unchanged
    - **Property 17: Workspace ownership enforcement** — Verify cross-user access returns 403
    - **Property 18: Log truncation** — Generate random log strings, verify ≤200 lines and ≤50KB output
    - **Property 21: OOM triggers reclamation** — Simulate OOM event, verify status → "error" and memory freed
    - **Validates: Requirements 5.1, 5.3, 5.4, 5.5, 5.7, 5.9, 8.5**

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. App uninstallation
  - [x] 10.1 Implement app uninstallation endpoint
    - Create `src/services/uninstallService.ts` with `uninstallApp(workspaceId, appInstanceId)` method
    - Step 1: Remove Docker Swarm service (within 30s)
    - Step 2: Subdomain route removal happens automatically when service labels are removed (Traefik label-based discovery)
    - Step 3: Drop app-specific tables from workspace schema
    - Step 4: Archive persistent volume to encrypted backup directory (`/var/lib/shoal/backups/{workspace_id}/{app_name}_{timestamp}.tar.enc`) before purging local volume
    - Step 5: Release memory budget via memoryService
    - Step 6: Deregister App_Connector from Shoal_Agent
    - On any step failure: mark instance as "removal-pending", return error indicating failed step
    - On success: delete AppInstance record, update available capacity
    - Create `DELETE /api/workspaces/:wsId/apps/:appId` route
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

  - [x] 10.2 Write property tests for uninstallation (Properties 22–23)
    - **Property 22: Partial failure marks removal-pending** — Inject failures at each cleanup step, verify status becomes "removal-pending" and error indicates which step failed
    - **Property 23: Uninstall frees memory** — For app with memory_limit_mb = X, verify available budget increases by exactly X after successful uninstall
    - **Validates: Requirements 9.4, 9.5**

- [x] 11. AI Agent layer
  - [x] 11.1 Implement App_Connector service and registry
    - Create `src/services/connectorService.ts` with methods:
      - `registerConnector(workspaceId, appInstanceId, connectorType, credentials, baseUrl)`: registers connector at deploy time
      - `deregisterConnector(workspaceId, appInstanceId)`: removes connector at uninstall time
      - `getWorkspaceConnectors(workspaceId)`: returns all active connectors for a workspace
    - Create `src/connectors/baseConnector.ts` with interface: `getSchema()`, `query(params)`, `getRecentEvents(since)`
    - Create `src/connectors/twentyConnector.ts` implementing the base interface for Twenty CRM API
    - Create `src/connectors/chatwootConnector.ts` implementing the base interface for Chatwoot API
    - _Requirements: 10.1, 10.2_

  - [x] 11.2 Implement Shoal_Agent prompt endpoint
    - Create `src/services/agentService.ts` with `executePrompt(workspaceId, userId, message)` method
    - Check AI credit budget (daily limit per workspace); reject with 429 if exceeded
    - Fetch all active App_Connectors for the workspace (tenant isolation — only user's own connectors)
    - For each running app: fetch context via connector (`getSchema()`, `getRecentEvents()`)
    - For stopped/uninstalled apps: include note in response that app must be started
    - Build LLM context window: system prompt + app schemas + fetched data + user message
    - Call LLM provider, deduct credits, log prompt/response for audit
    - Create `POST /api/workspaces/:wsId/agent/prompt` route
    - Return response, sources, and tokens used
    - _Requirements: 10.2, 10.3, 10.4, 10.5_

  - [x] 11.3 Implement AI credit budget tracking
    - Create `ai_credits` table migration: `workspace_id`, `daily_limit`, `used_today`, `last_reset_date`
    - Create `src/services/creditService.ts` with methods: `checkBudget(workspaceId)`, `deductCredits(workspaceId, tokensUsed)`, `resetDaily()`
    - Add daily reset logic (reset `used_today` when date changes)
    - _Requirements: 10.5_

  - [x] 11.4 Write property tests for AI Agent (Properties 24–26)
    - **Property 24: Agent tenant isolation** — Generate multi-workspace scenarios, verify agent only accesses connectors belonging to requesting user's workspace
    - **Property 25: Context injection covers all running apps** — For workspace with N running apps, verify N connectors are queried and injected into context
    - **Property 26: Credit budget enforcement** — Generate random (used_today, daily_limit) pairs, verify rejection when used >= limit
    - **Validates: Requirements 10.2, 10.3, 10.5**

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Integration wiring and production configuration
  - [x] 13.1 Wire all routes into Express app and finalize middleware order
    - Register all route modules in `src/app.ts` in correct order
    - Ensure middleware order: CORS → JSON parser → auth (selective) → workspace ownership → routes → error handler
    - Add request logging middleware (simple stdout JSON logging for low memory)
    - Verify all routes are accessible and return correct status codes for happy/error paths
    - _Requirements: 1.5, 5.7_

  - [x] 13.2 Create production Docker Swarm deployment scripts
    - Create `scripts/deploy.sh`: initializes Swarm (if not already), deploys stack, runs migrations
    - Create `scripts/backup-volumes.sh`: archives all workspace volumes with encryption
    - Create Traefik static configuration file with Let's Encrypt, wildcard cert for `*.shoalai.cloud`, HTTP→HTTPS redirect, and 30s timeout
    - Add health check endpoint to Docker service definition for the Backend API
    - Document environment variables and deployment steps in README
    - _Requirements: 6.1, 6.2, 6.5, 6.7, 8.1_

  - [x] 13.3 Write property tests for schema role isolation (Properties 19–20)
    - **Property 19: Database table rollback on creation failure** — Inject failures during table creation, verify no partially-created objects remain
    - **Property 20: Schema role isolation** — Create multiple workspace roles, verify cross-schema queries are denied
    - **Validates: Requirements 7.3, 7.4**

- [x] 14. Final checkpoint - Ensure full test suite passes
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document using fast-check (≥100 iterations)
- Unit tests validate specific examples and edge cases
- The Docker Swarm stack uses label-based Traefik routing — no manual route registration API needed
- All persistent volumes are at `/var/lib/shoal/volumes/{workspace_id}/{app_name}`
- Memory budget: 2048 MB infrastructure reserved, 6144 MB available for apps

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 3, "tasks": ["2.4", "4.1", "4.3"] },
    { "id": 4, "tasks": ["4.2", "4.4", "5.1", "5.2"] },
    { "id": 5, "tasks": ["5.3", "5.4", "7.1"] },
    { "id": 6, "tasks": ["7.2", "7.3"] },
    { "id": 7, "tasks": ["7.4", "8.1", "8.2", "8.3"] },
    { "id": 8, "tasks": ["8.4", "10.1"] },
    { "id": 9, "tasks": ["10.2", "11.1"] },
    { "id": 10, "tasks": ["11.2", "11.3"] },
    { "id": 11, "tasks": ["11.4", "13.1"] },
    { "id": 12, "tasks": ["13.2", "13.3"] }
  ]
}
```
