# Design Document: Hetzner Server Provisioning

## Overview

This feature integrates Hetzner Cloud server provisioning into the Shoal platform, extending the existing admin approval workflow to automatically provision dedicated Hetzner Cloud servers for approved users. The system follows the established connector pattern and adds a new `HetznerConnector` for communicating with the Hetzner Cloud API, a `ProvisioningService` for orchestrating server lifecycle, and a database migration for tracking server state.

The core flow is:

1. Admin approves a user → workspace is created → Hetzner server is provisioned
2. Server is bootstrapped (Docker + Traefik installed via SSH)
3. User can deploy apps from the catalog onto their dedicated server
4. Access links are generated pointing to deployed apps on the user's server

This design supports a future subscription model by storing server type per-record rather than hardcoding it globally.

## Architecture

```mermaid
graph TD
    Admin[Admin Dashboard] -->|POST /api/admin/users/:id/approve| AdminRoutes[Admin Routes]
    User[Approved User] -->|GET /api/servers/status| ServerRoutes[Server Routes]
    User -->|POST /api/workspaces/:wsId/apps| AppsRoutes[Apps Routes]

    AdminRoutes --> ProvisioningService[Provisioning Service]
    ServerRoutes --> ServerStatusService[Server Status Service]
    AppsRoutes --> DeploymentService[Deployment Service - Extended]

    ProvisioningService --> HetznerConnector[Hetzner Connector]
    ProvisioningService --> BootstrapService[Bootstrap Service]
    ServerStatusService --> HetznerConnector
    DeploymentService --> SSHDeployService[SSH Deploy Service]

    HetznerConnector -->|REST API| HetznerAPI[Hetzner Cloud API]
    BootstrapService -->|SSH| HetznerServer[Hetzner Server]
    SSHDeployService -->|SSH| HetznerServer

    ProvisioningService --> DB[(PostgreSQL)]
    ServerStatusService --> DB
    DeploymentService --> DB

    subgraph "New Components"
        HetznerConnector
        ProvisioningService
        BootstrapService
        SSHDeployService
        ServerStatusService
    end
```

### Component Responsibilities

| Component             | Responsibility                                                                  |
| --------------------- | ------------------------------------------------------------------------------- |
| `HetznerConnector`    | HTTP client for Hetzner Cloud API with retry logic, rate limiting, and auth     |
| `ProvisioningService` | Orchestrates server creation, polling, and lifecycle actions                    |
| `BootstrapService`    | SSH into new servers to install Docker, Traefik, and create directory structure |
| `SSHDeployService`    | Deploys apps to user servers via SSH + Docker commands                          |
| `ServerStatusService` | Manages status queries with 60-second cache invalidation                        |

## Components and Interfaces

### HetznerConnector

Located at `backend/src/connectors/hetznerConnector.ts`. Follows the existing connector pattern but implements a different interface than `AppConnector` since it manages infrastructure rather than app data.

```typescript
interface HetznerServerCreateParams {
  name: string;
  server_type: string;
  image: string;
  location: string;
  ssh_keys: string[];
}

interface HetznerServerResponse {
  id: number;
  name: string;
  status: string;
  public_net: {
    ipv4: { ip: string };
    ipv6: { ip: string };
  };
  server_type: { name: string };
}

interface HetznerActionResponse {
  action: {
    id: number;
    status: string;
    progress: number;
  };
}

interface HetznerConnectorConfig {
  apiToken: string;
  baseUrl?: string; // defaults to https://api.hetzner.cloud/v1
  timeoutMs?: number; // defaults to 30000
}

class HetznerConnector {
  constructor(config: HetznerConnectorConfig);

  createServer(
    params: HetznerServerCreateParams,
  ): Promise<HetznerServerResponse>;
  getServer(serverId: number): Promise<HetznerServerResponse>;
  deleteServer(serverId: number): Promise<HetznerActionResponse>;
  powerAction(
    serverId: number,
    action: "poweron" | "poweroff" | "shutdown",
  ): Promise<HetznerActionResponse>;
}
```

**Retry Logic:**

- HTTP 429: Wait `Retry-After` header duration (or 60s default), then retry once
- HTTP 5xx: Retry up to 3 times with exponential backoff (1s, 2s, 4s)
- HTTP 4xx (non-429): Immediate error propagation, no retry
- All requests have a 30-second timeout

### ProvisioningService

Located at `backend/src/services/provisioningService.ts`.

```typescript
interface ProvisionServerResult {
  serverId: string; // UUID from hetzner_servers table
  hetznerServerId: number;
  ipv4Address: string;
  ipv6Address: string;
  status: ServerStatus;
  serverType: string;
}

interface ServerActionResult {
  serverId: string;
  status: ServerStatus;
  action: string;
}

class ProvisioningService {
  provisionServer(
    workspaceId: string,
    serverType: string,
  ): Promise<ProvisionServerResult>;
  stopServer(serverId: string): Promise<ServerActionResult>;
  startServer(serverId: string): Promise<ServerActionResult>;
  deleteServer(serverId: string): Promise<ServerActionResult>;
  retryProvision(serverId: string): Promise<ProvisionServerResult>;
  getServerByWorkspace(workspaceId: string): Promise<ServerRecord | null>;
}
```

**Provisioning Flow:**

1. Insert Server_Record with status `provisioning`
2. Call `HetznerConnector.createServer()` with workspace-derived name
3. On success: store Hetzner server ID, IPs, update status to `initializing`
4. Poll Hetzner API every 10s for up to 5 minutes until server is `running`
5. Once running: trigger `BootstrapService` to install Docker/Traefik
6. On bootstrap success: update status to `running`
7. On any failure: update status to `error`, store failure reason

**Action Locking:**

- Use an in-memory lock map (`Map<string, { action: string, startedAt: Date }>`)
- Lock is acquired before any action, released on completion or after 5-minute timeout
- If a lock exists and hasn't timed out, reject the new action with a conflict error

### BootstrapService

Located at `backend/src/services/bootstrapService.ts`.

```typescript
interface BootstrapResult {
  success: boolean;
  output?: string; // stdout/stderr (truncated to 10,000 chars)
  error?: string;
}

class BootstrapService {
  bootstrapServer(
    ipv4Address: string,
    sshKeyName: string,
  ): Promise<BootstrapResult>;
}
```

**Bootstrap Steps:**

1. Connect via SSH (30s timeout, 3 retries at 10s intervals)
2. Upload and execute bootstrap script that:
   - Installs Docker Engine + Docker Compose
   - Installs and configures Traefik with Let's Encrypt
   - Creates directory structure: `/opt/shoal/apps/`, `/opt/shoal/config/`, `/opt/shoal/traefik/`
3. Verify Docker daemon is responsive (`docker info`)
4. Verify Traefik is accepting connections on port 80/443
5. Total timeout: 5 minutes from start

### ServerStatusService

Located at `backend/src/services/serverStatusService.ts`.

```typescript
interface ServerStatusResponse {
  serverId: string;
  status: ServerStatus;
  ipv4Address: string | null;
  serverType: string;
  deploymentReady: boolean;
  statusMessage: string;
  stale: boolean;
  lastUpdated: string;
}

class ServerStatusService {
  getStatus(workspaceId: string): Promise<ServerStatusResponse | null>;
}
```

**Cache Invalidation:**

- If `updated_at` is more than 60 seconds old, query Hetzner API for live status
- If Hetzner API is unreachable, return cached data with `stale: true`
- Deployment readiness: only `running` status → `deploymentReady: true`

### Access Link Generation

```typescript
function generateAccessLink(
  appName: string,
  workspaceSlug: string,
  domain: string | undefined,
  serverIpv4: string,
  applicationPort: number,
): string {
  if (domain) {
    return `https://${appName}-${workspaceSlug}.${domain}`;
  }
  return `http://${serverIpv4}:${applicationPort}`;
}
```

### Admin Approval Endpoint Extension

The existing `POST /api/admin/users/:userId/approve` endpoint will be added to the admin routes:

```typescript
// POST /api/admin/users/:userId/approve
// Body: { server_type?: string }  // optional override
// Response: { user_id, workspace_slug, server: ProvisionServerResult | existingServerDetails }
```

**Flow:**

1. Validate user exists and status is `pending_approval`
2. Create workspace if not exists (slug from email local part)
3. Check if Server_Record already exists:
   - If exists with active status → return existing details (idempotent)
   - If not exists → trigger provisioning
4. Update user status to `approved`

### New Routes

```typescript
// backend/src/routes/servers.ts

// GET /api/workspaces/:wsId/server - Get server status (user)
// POST /api/admin/users/:userId/approve - Approve user + provision (admin)
// POST /api/admin/servers/:serverId/stop - Stop server (admin)
// POST /api/admin/servers/:serverId/start - Start server (admin)
// DELETE /api/admin/servers/:serverId - Delete server (admin)
// POST /api/admin/servers/:serverId/retry - Retry provisioning (admin)
```

## Data Models

### Database Migration: `006_hetzner_servers.sql`

```sql
-- Migration: 006_hetzner_servers
-- Description: Create hetzner_servers table for tracking provisioned Hetzner Cloud servers

-- Create server status enum
CREATE TYPE server_status AS ENUM (
  'provisioning',
  'initializing',
  'running',
  'stopping',
  'off',
  'deleting',
  'error'
);

-- Create hetzner_servers table
CREATE TABLE hetzner_servers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  hetzner_server_id INTEGER UNIQUE,
  server_name VARCHAR(255) NOT NULL,
  ipv4_address VARCHAR(45),
  ipv6_address VARCHAR(45),
  server_type VARCHAR(100) NOT NULL,
  status server_status NOT NULL DEFAULT 'provisioning',
  location VARCHAR(100) NOT NULL,
  error_output TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes for efficient lookups
CREATE INDEX idx_hetzner_servers_workspace_id ON hetzner_servers(workspace_id);
CREATE INDEX idx_hetzner_servers_hetzner_server_id ON hetzner_servers(hetzner_server_id);
CREATE INDEX idx_hetzner_servers_status ON hetzner_servers(status);

-- Add status column to users table for approval workflow
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending_approval';
CREATE INDEX idx_users_status ON users(status);
```

### TypeScript Types

```typescript
// backend/src/types/server.ts

export type ServerStatus =
  | "provisioning"
  | "initializing"
  | "running"
  | "stopping"
  | "off"
  | "deleting"
  | "error";

export interface ServerRecord {
  id: string;
  workspace_id: string;
  hetzner_server_id: number | null;
  server_name: string;
  ipv4_address: string | null;
  ipv6_address: string | null;
  server_type: string;
  status: ServerStatus;
  location: string;
  error_output: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
}
```

### Environment Configuration Extension

```typescript
// Additions to backend/src/config/env.ts

interface EnvConfig {
  // ... existing fields ...
  HETZNER_API_TOKEN: string;
  HETZNER_DEFAULT_SERVER_TYPE: string;
  HETZNER_DEFAULT_LOCATION: string;
  HETZNER_DEFAULT_IMAGE: string;
  HETZNER_SSH_KEY_NAME: string;
}

// New fields with defaults:
HETZNER_API_TOKEN: optionalEnv('HETZNER_API_TOKEN', ''),
HETZNER_DEFAULT_SERVER_TYPE: optionalEnv('HETZNER_DEFAULT_SERVER_TYPE', '') || 'cx22',
HETZNER_DEFAULT_LOCATION: optionalEnv('HETZNER_DEFAULT_LOCATION', '') || 'nbg1',
HETZNER_DEFAULT_IMAGE: optionalEnv('HETZNER_DEFAULT_IMAGE', '') || 'ubuntu-22.04',
HETZNER_SSH_KEY_NAME: optionalEnv('HETZNER_SSH_KEY_NAME', '') || 'default',
```

Empty strings are treated as "not set" and fall through to defaults.

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Server name format derivation

_For any_ workspace slug, the server name passed to the Hetzner Cloud API SHALL follow the format `{workspace_slug}-server`, and the Server_Record SHALL be linked to the correct workspace_id.

**Validates: Requirements 1.1, 1.2**

### Property 2: Hetzner response data round-trip

_For any_ successful Hetzner Cloud API server creation response containing a server ID, IPv4 address, and IPv6 address, the Provisioning Service SHALL persist all three values in the Server_Record such that querying the record returns the same values.

**Validates: Requirements 1.3**

### Property 3: Provisioning error recording

_For any_ error response from the Hetzner Cloud API during server creation, the Provisioning Service SHALL store the error reason in the Server_Record and set status to "error".

**Validates: Requirements 1.5**

### Property 4: Bearer token authentication on all requests

_For any_ request made by the Hetzner Connector to the Hetzner Cloud API, the request SHALL include an `Authorization: Bearer {token}` header where token equals the configured `HETZNER_API_TOKEN`.

**Validates: Requirements 2.1**

### Property 5: Server creation request parameter completeness

_For any_ server creation call, the Hetzner Connector SHALL send a request body containing name, server_type, image, location, and ssh_keys fields, and SHALL return the server's ID, IPv4, and IPv6 from the response.

**Validates: Requirements 2.2**

### Property 6: Server details response extraction

_For any_ server details response from the Hetzner Cloud API, the Hetzner Connector SHALL return the server's status, IPv4 address, IPv6 address, and server type.

**Validates: Requirements 2.3**

### Property 7: Rate limit retry with correct delay

_For any_ HTTP 429 response with a Retry-After header value N (where N is a positive integer), the Hetzner Connector SHALL wait at least N seconds before retrying. If Retry-After is absent, it SHALL wait 60 seconds.

**Validates: Requirements 2.6**

### Property 8: Exponential backoff on 5xx errors

_For any_ HTTP 5xx error response, the Hetzner Connector SHALL retry up to 3 times with delays of at least 1s, 2s, and 4s respectively, and propagate the error if all retries fail.

**Validates: Requirements 2.7**

### Property 9: No retry on non-429 client errors

_For any_ HTTP 4xx error response (excluding 429), the Hetzner Connector SHALL immediately propagate the error without any retry attempts.

**Validates: Requirements 2.8**

### Property 10: Lifecycle action triggers correct API call and state transition

_For any_ server in a valid pre-action state, when a lifecycle action (stop, start, or delete) is requested, the Provisioning Service SHALL send the corresponding API call and transition the Server_Record to the correct intermediate status (stopping, initializing, or deleting respectively).

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 11: Action locking prevents concurrent operations

_For any_ server with an in-progress action, a subsequent stop, start, or delete request on the same server SHALL be rejected until the first action completes or 5 minutes elapse.

**Validates: Requirements 3.4**

### Property 12: Lifecycle error preserves previous state

_For any_ API error during a lifecycle action (stop, start, or delete), the Provisioning Service SHALL set status to "error" and preserve the previous server state data in the error response.

**Validates: Requirements 3.6**

### Property 13: Status cache invalidation threshold

_For any_ server status request where the Server_Record's `updated_at` is more than 60 seconds old, the Platform SHALL query the Hetzner Cloud API for a live status update. For records fresher than 60 seconds, no API call SHALL be made.

**Validates: Requirements 4.2**

### Property 14: Status endpoint returns correct deployment readiness

_For any_ server with status "running", the response SHALL include `deploymentReady: true`. For any server with status in {stopping, off, deleting, error, initializing}, the response SHALL include `deploymentReady: false` with the current status value.

**Validates: Requirements 4.1, 4.3, 4.4, 4.5**

### Property 15: Graceful fallback on API unreachability

_For any_ Hetzner API error during a live status refresh, the Platform SHALL return the cached Server_Record data with `stale: true`.

**Validates: Requirements 4.7**

### Property 16: Deployment precondition — server must be running

_For any_ deployment request where the user's server status is not "running", the Platform SHALL reject the request with an error indicating the current status and that "running" is required.

**Validates: Requirements 5.1, 5.4**

### Property 17: Successful deployment creates complete app_instance record

_For any_ successful application deployment, the Platform SHALL create an app_instance record with status "running", a valid Access_Link, the catalog-defined memory allocation, and a deployment timestamp.

**Validates: Requirements 5.3**

### Property 18: Deployment cleanup on failure

_For any_ deployment that fails after partial resource creation (SSH failure, timeout), the Platform SHALL remove all partially created deployment resources leaving no orphaned records.

**Validates: Requirements 5.5, 5.7**

### Property 19: Duplicate deployment rejection

_For any_ deployment request for an application that already has an app_instance with status other than "stopped" in the same workspace, the Platform SHALL reject the request with a conflict error.

**Validates: Requirements 5.6**

### Property 20: Access link format with domain configured

_For any_ app name, workspace slug, and configured domain value, the generated Access_Link SHALL follow the format `https://{app_name}-{workspace_slug}.{domain}`.

**Validates: Requirements 6.1**

### Property 21: Access link format without domain

_For any_ server IPv4 address and application port (1024–65535), when no domain is configured, the generated Access_Link SHALL follow the format `http://{server_ipv4}:{application_port}`.

**Validates: Requirements 6.2**

### Property 22: Access link persistence round-trip

_For any_ generated Access_Link, storing it in the app_instance record and subsequently retrieving it via the applications list endpoint SHALL return the identical link value.

**Validates: Requirements 6.6**

### Property 23: Initial Server_Record state

_For any_ newly created Server_Record, the initial status SHALL be "provisioning" and hetzner_server_id, ipv4_address, and ipv6_address SHALL be NULL.

**Validates: Requirements 7.4**

### Property 24: Email-to-slug derivation

_For any_ email address, the workspace slug derived during admin approval SHALL be the email local part lowercased with non-alphanumeric characters replaced by hyphens and truncated to 63 characters.

**Validates: Requirements 8.2**

### Property 25: Approval idempotency for existing servers

_For any_ user who already has a Server_Record with status in {provisioning, initializing, running, stopping, off}, approving the user SHALL skip provisioning and return existing server details.

**Validates: Requirements 8.5**

### Property 26: Approval rejection for invalid user state

_For any_ userId that does not exist or whose status is not "pending_approval", the approve endpoint SHALL reject the request with an error.

**Validates: Requirements 8.6**

### Property 27: Environment config defaults

_For any_ of the environment variables HETZNER_DEFAULT_SERVER_TYPE, HETZNER_DEFAULT_LOCATION, HETZNER_DEFAULT_IMAGE, or HETZNER_SSH_KEY_NAME, if the value is not set or is an empty string, the Platform SHALL use the respective default values (cx22, nbg1, ubuntu-22.04, default).

**Validates: Requirements 9.2, 9.3, 9.4, 9.6, 9.7**

### Property 28: Bootstrap failure output truncation

_For any_ bootstrap script failure producing output longer than 10,000 characters, the Provisioning Service SHALL store exactly the first 10,000 characters in the Server_Record's error_output field.

**Validates: Requirements 10.7**

### Property 29: Bootstrap success transitions status to running

_For any_ server in "initializing" status where the bootstrap script completes successfully (Docker daemon responsive, Traefik accepting connections), the Provisioning Service SHALL update the Server_Record status to "running".

**Validates: Requirements 10.6**

## Error Handling

### Error Categories

| Error Type                 | HTTP Status | Scenario                                   |
| -------------------------- | ----------- | ------------------------------------------ |
| `ValidationError`          | 400         | Invalid request params, missing fields     |
| `UnauthorizedError`        | 401         | Missing or invalid JWT                     |
| `ForbiddenError`           | 403         | Non-admin accessing admin endpoints        |
| `NotFoundError`            | 404         | User/server/workspace not found            |
| `ConflictError`            | 409         | Duplicate deployment, action lock conflict |
| `HetznerApiError`          | 502         | Hetzner API errors after retries exhausted |
| `ProvisioningTimeoutError` | 504         | Server didn't reach running state in 5 min |
| `ServiceUnavailableError`  | 503         | HETZNER_API_TOKEN not configured           |

### New Error Classes

```typescript
// Additions to backend/src/utils/errors.ts

export class HetznerApiError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super("ORCHESTRATOR_ERROR", message, details); // reuse 502 status
    this.name = "HetznerApiError";
  }
}

export class ProvisioningTimeoutError extends AppError {
  constructor(
    message: string = "Server provisioning timed out",
    details: Record<string, unknown> = {},
  ) {
    super("DEPLOYMENT_TIMEOUT", message, details); // reuse 504 status
    this.name = "ProvisioningTimeoutError";
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message: string = "Service not configured",
    details: Record<string, unknown> = {},
  ) {
    super("CATALOG_UNAVAILABLE", message, details); // reuse 503 status
    this.name = "ServiceUnavailableError";
  }
}
```

### Rollback Strategy

All multi-step operations use compensating transactions:

1. **Provisioning failure after Server_Record insert**: Set status to "error", store failure reason
2. **Bootstrap failure after server created**: Leave Hetzner server intact (admin can retry), set status to "error"
3. **Deployment failure after app_instance insert**: Delete the app_instance record, log the failure
4. **Server deletion partial failure**: Set status to "error", preserve data for admin review

### Rate Limiting Resilience

The `HetznerConnector` handles rate limiting transparently:

- 429 responses are retried after the specified delay
- A circuit breaker pattern is not needed for MVP since admin-triggered actions are low-frequency

## Testing Strategy

### Property-Based Tests (using fast-check)

Property-based testing is applicable here because:

- The connector has clear input/output behavior with retry logic that varies meaningfully with input
- Access link generation is a pure function across a wide input space
- Status mapping and cache invalidation logic are deterministic based on inputs
- Email-to-slug derivation is a pure transformation

**Configuration**: Each property test runs a minimum of 100 iterations.

**PBT Library**: `fast-check` (already in devDependencies)

Tests will be located at `backend/tests/property/hetzner.property.test.ts` and cover Properties 1–29 as defined above.

**Tag format**: `Feature: hetzner-server-provisioning, Property {N}: {title}`

### Unit Tests

Unit tests cover specific examples and edge cases:

- Requirement 1.6: Retry count enforcement (3 attempts max)
- Requirement 1.7: 5-minute timeout triggers error status
- Requirement 2.4: Power actions (power_on, power_off, shutdown) — finite set
- Requirement 2.5: Server deletion confirmation
- Requirement 2.9: 30-second timeout configuration
- Requirement 3.7: Action lock timeout and release
- Requirement 4.3, 4.4: Specific status → readiness indicator mappings
- Requirement 4.6: No Server_Record returns null response
- Requirement 5.7: 120-second deployment timeout
- Requirement 6.5: DNS failure fallback to IP-based link
- Requirement 7.2: UNIQUE constraint violation
- Requirement 8.4: Admin role requirement
- Requirement 8.7: Workspace creation failure rollback
- Requirement 9.5: Missing API token → 503 response
- Requirement 10.8: 5-minute bootstrap timeout

### Integration Tests

Integration tests verify external service interactions:

- Requirement 10.1–10.5: SSH bootstrap script execution (mocked SSH)
- Requirement 6.3: DNS A record creation (mocked DNS provider)
- Requirement 11.1–11.9: Build pipeline verification (smoke tests)

### Test File Structure

```
backend/tests/
├── property/
│   └── hetzner.property.test.ts      # Properties 1–29
├── unit/
│   ├── connectors/
│   │   └── hetznerConnector.test.ts   # Connector unit tests
│   ├── services/
│   │   ├── provisioningService.test.ts
│   │   ├── bootstrapService.test.ts
│   │   ├── serverStatusService.test.ts
│   │   └── accessLinkService.test.ts
│   └── routes/
│       └── serverRoutes.test.ts
└── integration/
    └── hetznerProvisioning.test.ts
```
