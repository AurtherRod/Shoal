# Implementation Plan: Hetzner Server Provisioning

## Overview

This plan implements Hetzner Cloud server provisioning for the Shoal platform. It covers the HetznerConnector (API client with retry logic), ProvisioningService (server lifecycle orchestration), BootstrapService (SSH server setup), SSHDeployService (app deployment via SSH), ServerStatusService (cached status queries), database migration, new routes, environment config extensions, and comprehensive property-based and unit tests.

## Tasks

- [x] 1. Set up types, environment config, and database migration
  - [x] 1.1 Create TypeScript types for server provisioning
    - Create `backend/src/types/server.ts` with `ServerStatus` type union, `ServerRecord` interface, `HetznerServerCreateParams`, `HetznerServerResponse`, `HetznerActionResponse`, and `HetznerConnectorConfig` interfaces
    - _Requirements: 7.1, 7.5_

  - [x] 1.2 Extend environment configuration with Hetzner variables
    - Add `HETZNER_API_TOKEN`, `HETZNER_DEFAULT_SERVER_TYPE`, `HETZNER_DEFAULT_LOCATION`, `HETZNER_DEFAULT_IMAGE`, `HETZNER_SSH_KEY_NAME` to `backend/src/config/env.ts` `EnvConfig` interface and `loadEnvConfig()` function
    - Empty string values should fall through to defaults (cx22, nbg1, ubuntu-22.04, default)
    - Update `.env.example` with the new variables and descriptions
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6, 9.7_

  - [x] 1.3 Create database migration 006_hetzner_servers.sql
    - Create `backend/migrations/006_hetzner_servers.sql` with the `server_status` enum, `hetzner_servers` table, indexes on workspace_id/hetzner_server_id/status, and ALTER TABLE users ADD COLUMN status
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [x] 1.4 Add new error classes
    - Add `HetznerApiError`, `ProvisioningTimeoutError`, and `ServiceUnavailableError` to `backend/src/utils/errors.ts`
    - _Requirements: 2.6, 2.7, 9.5_

- [x] 2. Implement HetznerConnector
  - [x] 2.1 Create HetznerConnector class
    - Create `backend/src/connectors/hetznerConnector.ts` implementing `createServer()`, `getServer()`, `deleteServer()`, and `powerAction()` methods
    - All requests must include `Authorization: Bearer {token}` header
    - Enforce 30-second timeout per API call
    - Implement HTTP 429 retry logic (wait Retry-After seconds or 60s default)
    - Implement 5xx exponential backoff (1s, 2s, 4s, up to 3 retries)
    - Immediately propagate non-429 4xx errors without retry
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9_

  - [x] 2.2 Write property tests for HetznerConnector - Bearer token authentication
    - **Property 4: Bearer token authentication on all requests**
    - **Validates: Requirements 2.1**

  - [x] 2.3 Write property tests for HetznerConnector - request parameter completeness
    - **Property 5: Server creation request parameter completeness**
    - **Validates: Requirements 2.2**

  - [x] 2.4 Write property tests for HetznerConnector - server details extraction
    - **Property 6: Server details response extraction**
    - **Validates: Requirements 2.3**

  - [x] 2.5 Write property tests for HetznerConnector - rate limit retry
    - **Property 7: Rate limit retry with correct delay**
    - **Validates: Requirements 2.6**

  - [x] 2.6 Write property tests for HetznerConnector - exponential backoff
    - **Property 8: Exponential backoff on 5xx errors**
    - **Validates: Requirements 2.7**

  - [x] 2.7 Write property tests for HetznerConnector - no retry on 4xx
    - **Property 9: No retry on non-429 client errors**
    - **Validates: Requirements 2.8**

  - [x] 2.8 Write unit tests for HetznerConnector
    - Test 30-second timeout configuration
    - Test power actions (power_on, power_off, shutdown)
    - Test server deletion confirmation
    - Create `backend/tests/unit/connectors/hetznerConnector.test.ts`
    - _Requirements: 2.4, 2.5, 2.9_

- [x] 3. Checkpoint - Connector implementation verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement ProvisioningService
  - [x] 4.1 Create ProvisioningService class
    - Create `backend/src/services/provisioningService.ts` with `provisionServer()`, `stopServer()`, `startServer()`, `deleteServer()`, `retryProvision()`, and `getServerByWorkspace()` methods
    - Implement in-memory action lock map with 5-minute timeout
    - Implement provisioning flow: insert Server_Record → call HetznerConnector → store IPs → poll until running → trigger bootstrap
    - Poll Hetzner API every 10s for up to 5 minutes during provisioning
    - On failure: set status to "error" and store failure reason
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [x] 4.2 Write property tests for ProvisioningService - server name format
    - **Property 1: Server name format derivation**
    - **Validates: Requirements 1.1, 1.2**

  - [x] 4.3 Write property tests for ProvisioningService - data round-trip
    - **Property 2: Hetzner response data round-trip**
    - **Validates: Requirements 1.3**

  - [x] 4.4 Write property tests for ProvisioningService - error recording
    - **Property 3: Provisioning error recording**
    - **Validates: Requirements 1.5**

  - [x] 4.5 Write property tests for ProvisioningService - lifecycle actions
    - **Property 10: Lifecycle action triggers correct API call and state transition**
    - **Validates: Requirements 3.1, 3.2, 3.3**

  - [x] 4.6 Write property tests for ProvisioningService - action locking
    - **Property 11: Action locking prevents concurrent operations**
    - **Validates: Requirements 3.4**

  - [x] 4.7 Write property tests for ProvisioningService - lifecycle error
    - **Property 12: Lifecycle error preserves previous state**
    - **Validates: Requirements 3.6**

  - [x] 4.8 Write property tests for ProvisioningService - initial record state
    - **Property 23: Initial Server_Record state**
    - **Validates: Requirements 7.4**

  - [x] 4.9 Write unit tests for ProvisioningService
    - Test retry count enforcement (3 attempts max)
    - Test 5-minute timeout triggers error status
    - Test action lock timeout and release
    - Create `backend/tests/unit/services/provisioningService.test.ts`
    - _Requirements: 1.6, 1.7, 3.7_

- [x] 5. Implement BootstrapService
  - [x] 5.1 Create BootstrapService class
    - Create `backend/src/services/bootstrapService.ts` with `bootstrapServer()` method
    - SSH connection with 30s timeout, 3 retries at 10s intervals
    - Execute bootstrap script: install Docker + Compose, install/configure Traefik, create directory structure
    - Verify Docker daemon responsive and Traefik accepting connections
    - Total timeout: 5 minutes
    - Truncate failure output to 10,000 characters
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

  - [x] 5.2 Write property tests for BootstrapService - output truncation
    - **Property 28: Bootstrap failure output truncation**
    - **Validates: Requirements 10.7**

  - [x] 5.3 Write property tests for BootstrapService - success transition
    - **Property 29: Bootstrap success transitions status to running**
    - **Validates: Requirements 10.6**

  - [x] 5.4 Write unit tests for BootstrapService
    - Test 5-minute bootstrap timeout
    - Test SSH connection retries (3 attempts, 10s intervals)
    - Create `backend/tests/unit/services/bootstrapService.test.ts`
    - _Requirements: 10.1, 10.8_

- [x] 6. Checkpoint - Core services verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement ServerStatusService
  - [x] 7.1 Create ServerStatusService class
    - Create `backend/src/services/serverStatusService.ts` with `getStatus()` method
    - Query DB for Server_Record, check `updated_at` age
    - If > 60s stale, query Hetzner API for live status and update record
    - If Hetzner unreachable, return cached data with `stale: true`
    - Return `deploymentReady: true` only for "running" status
    - Return null if no Server_Record exists for workspace
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x] 7.2 Write property tests for ServerStatusService - cache invalidation
    - **Property 13: Status cache invalidation threshold**
    - **Validates: Requirements 4.2**

  - [x] 7.3 Write property tests for ServerStatusService - deployment readiness
    - **Property 14: Status endpoint returns correct deployment readiness**
    - **Validates: Requirements 4.1, 4.3, 4.4, 4.5**

  - [x] 7.4 Write property tests for ServerStatusService - stale fallback
    - **Property 15: Graceful fallback on API unreachability**
    - **Validates: Requirements 4.7**

  - [x] 7.5 Write unit tests for ServerStatusService
    - Test specific status → readiness indicator mappings
    - Test no Server_Record returns null
    - Create `backend/tests/unit/services/serverStatusService.test.ts`
    - _Requirements: 4.3, 4.4, 4.6_

- [x] 8. Implement SSHDeployService and access link generation
  - [x] 8.1 Create SSHDeployService
    - Create `backend/src/services/sshDeployService.ts` with deployment logic via SSH + Docker commands
    - Verify server status is "running" before deployment
    - Connect via SSH within 30s, complete deployment within 120s
    - Create app_instance record on success
    - Clean up partial resources on failure
    - Reject duplicate deployments (app already deployed with status != "stopped")
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x] 8.2 Create access link generation utility
    - Create `generateAccessLink()` function in `backend/src/services/sshDeployService.ts` or separate utility
    - If domain configured: `https://{appName}-{workspaceSlug}.{domain}`
    - If no domain: `http://{serverIpv4}:{applicationPort}`
    - _Requirements: 6.1, 6.2, 6.5, 6.6_

  - [x] 8.3 Write property tests for deployment precondition
    - **Property 16: Deployment precondition — server must be running**
    - **Validates: Requirements 5.1, 5.4**

  - [x] 8.4 Write property tests for successful deployment record
    - **Property 17: Successful deployment creates complete app_instance record**
    - **Validates: Requirements 5.3**

  - [x] 8.5 Write property tests for deployment cleanup
    - **Property 18: Deployment cleanup on failure**
    - **Validates: Requirements 5.5, 5.7**

  - [x] 8.6 Write property tests for duplicate deployment rejection
    - **Property 19: Duplicate deployment rejection**
    - **Validates: Requirements 5.6**

  - [x] 8.7 Write property tests for access link with domain
    - **Property 20: Access link format with domain configured**
    - **Validates: Requirements 6.1**

  - [x] 8.8 Write property tests for access link without domain
    - **Property 21: Access link format without domain**
    - **Validates: Requirements 6.2**

  - [x] 8.9 Write property tests for access link persistence
    - **Property 22: Access link persistence round-trip**
    - **Validates: Requirements 6.6**

  - [x] 8.10 Write unit tests for SSHDeployService and access links
    - Test 120-second deployment timeout
    - Test DNS failure fallback to IP-based link
    - Create `backend/tests/unit/services/sshDeployService.test.ts` and `backend/tests/unit/services/accessLinkService.test.ts`
    - _Requirements: 5.7, 6.5_

- [x] 9. Checkpoint - All services verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement routes and admin approval workflow
  - [x] 10.1 Create server routes
    - Create `backend/src/routes/servers.ts` with:
      - `GET /api/workspaces/:wsId/server` — user server status endpoint
      - `POST /api/admin/users/:userId/approve` — admin approval + provisioning
      - `POST /api/admin/servers/:serverId/stop` — admin stop server
      - `POST /api/admin/servers/:serverId/start` — admin start server
      - `DELETE /api/admin/servers/:serverId` — admin delete server
      - `POST /api/admin/servers/:serverId/retry` — admin retry provisioning
    - Wire routes into `backend/src/app.ts`
    - Require admin role for admin endpoints
    - Check HETZNER_API_TOKEN configured, return 503 if not
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 8.1, 8.4, 9.5_

  - [x] 10.2 Implement admin approval logic
    - Validate user exists with status "pending_approval"
    - Create workspace from email slug (lowercase, non-alphanumeric → hyphens, max 63 chars)
    - Check for existing Server_Record (idempotent: skip provisioning if exists)
    - Trigger ProvisioningService.provisionServer()
    - Update user status to "approved"
    - _Requirements: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7_

  - [x] 10.3 Write property tests for email-to-slug derivation
    - **Property 24: Email-to-slug derivation**
    - **Validates: Requirements 8.2**

  - [x] 10.4 Write property tests for approval idempotency
    - **Property 25: Approval idempotency for existing servers**
    - **Validates: Requirements 8.5**

  - [x] 10.5 Write property tests for approval rejection
    - **Property 26: Approval rejection for invalid user state**
    - **Validates: Requirements 8.6**

  - [x] 10.6 Write property tests for environment config defaults
    - **Property 27: Environment config defaults**
    - **Validates: Requirements 9.2, 9.3, 9.4, 9.6, 9.7**

  - [x] 10.7 Write unit tests for server routes and admin approval
    - Test admin role requirement
    - Test workspace creation failure rollback
    - Test missing API token → 503 response
    - Test UNIQUE constraint violation handling
    - Create `backend/tests/unit/routes/serverRoutes.test.ts`
    - _Requirements: 7.2, 8.4, 8.7, 9.5_

- [x] 11. Checkpoint - Routes and approval workflow verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Integration wiring and final tests
  - [x] 12.1 Wire all components together in app.ts
    - Register server routes in `backend/src/app.ts`
    - Ensure proper middleware ordering (authenticate, workspaceOwnership)
    - Add startup check: log warning if HETZNER_API_TOKEN not set
    - _Requirements: 9.1, 9.5, 11.7, 11.8_

  - [x] 12.2 Write integration tests for provisioning flow
    - Test end-to-end admin approval → workspace creation → server provisioning (mocked Hetzner API)
    - Test SSH bootstrap execution (mocked SSH)
    - Create `backend/tests/integration/hetznerProvisioning.test.ts`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [x] 12.3 Update .env.example and verify build
    - Ensure `.env.example` has all new Hetzner variables with comments
    - Verify `npm run build` compiles without errors
    - Verify `npm test` passes all tests
    - _Requirements: 11.1, 11.2, 11.3, 11.5_

- [x] 13. Final checkpoint - Full feature verified
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties (29 properties from design)
- Unit tests validate specific examples and edge cases
- The design uses TypeScript throughout, matching the existing project stack
- Property tests use `fast-check` (already in devDependencies) and follow the pattern in `backend/tests/property/`
- All property test files go in `backend/tests/property/hetzner.property.test.ts`
- Unit test files follow existing directory structure under `backend/tests/unit/`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8"] },
    { "id": 3, "tasks": ["4.1", "5.1"] },
    {
      "id": 4,
      "tasks": [
        "4.2",
        "4.3",
        "4.4",
        "4.5",
        "4.6",
        "4.7",
        "4.8",
        "4.9",
        "5.2",
        "5.3",
        "5.4"
      ]
    },
    { "id": 5, "tasks": ["7.1", "8.1", "8.2"] },
    {
      "id": 6,
      "tasks": [
        "7.2",
        "7.3",
        "7.4",
        "7.5",
        "8.3",
        "8.4",
        "8.5",
        "8.6",
        "8.7",
        "8.8",
        "8.9",
        "8.10"
      ]
    },
    { "id": 7, "tasks": ["10.1", "10.2"] },
    { "id": 8, "tasks": ["10.3", "10.4", "10.5", "10.6", "10.7"] },
    { "id": 9, "tasks": ["12.1"] },
    { "id": 10, "tasks": ["12.2", "12.3"] }
  ]
}
```
