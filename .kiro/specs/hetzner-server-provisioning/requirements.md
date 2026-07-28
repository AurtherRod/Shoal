# Requirements Document

## Introduction

This feature integrates Hetzner Cloud server provisioning into the Shoal platform. When an admin approves a registered user, the platform automatically provisions a dedicated Hetzner Cloud server for that user. Users can then deploy applications from the platform's app catalog onto their Hetzner server and access deployed applications via generated links. The feature follows the existing connector pattern and integrates with the current admin approval, workspace, and deployment workflows.

**Future consideration:** The architecture should accommodate a future subscription model where server type, resources, and provisioning behavior may vary based on a user's subscription tier. This is out of scope for the current iteration but informs design decisions (e.g., server type stored per-record rather than hardcoded).

**Deployment target:** The backend will be deployed on an AWS Ubuntu machine with PostgreSQL and Docker. The frontend will be hosted on Hostinger. A build and deployment guide must be provided covering database setup, seed data, Docker installation, and build verification.

## Glossary

- **Platform**: The Shoal Node.js/Express backend application that manages users, workspaces, and deployments
- **Hetzner_Cloud_API**: The external REST API at `api.hetzner.cloud/v1` used to manage cloud servers
- **Hetzner_Connector**: The service module implementing the connector pattern to communicate with the Hetzner_Cloud_API
- **Server_Record**: A database record storing the association between a user/workspace and their provisioned Hetzner Cloud server
- **Admin**: A user with role "admin" who can approve or reject user registrations
- **Approved_User**: A registered user whose account has been approved by an Admin
- **Server_Type**: The Hetzner Cloud machine configuration (CPU, RAM, disk) selected for provisioning (e.g., cx22)
- **Server_Status**: The current state of a Hetzner Cloud server (provisioning, initializing, running, stopping, off, deleting, error)
- **Provisioning_Service**: The backend service responsible for orchestrating server creation via the Hetzner_Cloud_API
- **Access_Link**: A URL generated for a deployed application that allows the user to reach it on their Hetzner server
- **App_Catalog**: The existing catalog of available applications that users can deploy

## Requirements

### Requirement 1: User Approval Triggers Server Provisioning

**User Story:** As an admin, I want the platform to automatically provision a Hetzner Cloud server when I approve a user, so that the user has dedicated infrastructure ready for deployments.

#### Acceptance Criteria

1. WHEN an Admin approves a user, THE Provisioning_Service SHALL create exactly one Hetzner Cloud server via the Hetzner_Cloud_API with the configured Server_Type, location, and a server name following the format `{workspace_slug}-server`
2. WHEN an Admin approves a user, THE Platform SHALL create a Server_Record in the database linking the Approved_User's workspace to the provisioned server (one server per user, enforced at the database level via UNIQUE constraint on workspace_id)
3. WHEN the Hetzner_Cloud_API returns a successful server creation response, THE Provisioning_Service SHALL store the server ID, IPv4 address, and IPv6 address in the Server_Record
4. WHEN the Hetzner_Cloud_API returns a successful server creation response, THE Provisioning_Service SHALL update the Server_Record status to "initializing" and poll the Hetzner_Cloud_API at intervals of no more than 10 seconds until the server reports "running" or a maximum timeout of 5 minutes is reached
5. IF the Hetzner_Cloud_API returns an error during server creation, THEN THE Provisioning_Service SHALL record the failure reason in the Server_Record with status "error" and notify the Admin via the platform dashboard (visible on the admin users list as a provisioning error indicator)
6. IF the Hetzner_Cloud_API returns an error during server creation, THEN THE Provisioning_Service SHALL allow the Admin to retry provisioning for that user up to a maximum of 3 attempts per approval action
7. IF the server does not reach "running" status within 5 minutes of creation, THEN THE Provisioning_Service SHALL update the Server_Record status to "error" and notify the Admin via the platform dashboard

### Requirement 2: Hetzner Connector Integration

**User Story:** As a developer, I want a Hetzner connector following the existing connector pattern, so that the platform can communicate with the Hetzner Cloud API in a standardized way.

#### Acceptance Criteria

1. THE Hetzner_Connector SHALL authenticate all requests to the Hetzner_Cloud_API using a Bearer token from the platform configuration
2. WHEN a server creation request is made, THE Hetzner_Connector SHALL send the parameters name, server_type, image, location, and ssh_keys to the Hetzner_Cloud_API and return the created server's ID, IPv4 address, and IPv6 address upon success
3. WHEN a server details request is made with a server ID, THE Hetzner_Connector SHALL return the server's status, IPv4 address, IPv6 address, and server type from the Hetzner_Cloud_API
4. WHEN a power action request is made, THE Hetzner_Connector SHALL send the specified action (power_on, power_off, or shutdown) to the Hetzner_Cloud_API and return confirmation that the action was accepted
5. WHEN a server deletion request is made with a server ID, THE Hetzner_Connector SHALL send a delete request to the Hetzner_Cloud_API and return confirmation that the deletion was initiated
6. IF the Hetzner_Cloud_API returns a rate limit response (HTTP 429), THEN THE Hetzner_Connector SHALL retry the request after the duration specified in the Retry-After header, or after 60 seconds if the Retry-After header is absent
7. IF the Hetzner_Cloud_API returns a 5xx error, THEN THE Hetzner_Connector SHALL retry the request up to 3 times with exponential backoff starting at 1 second, and propagate the error to the caller if all retries are exhausted
8. IF the Hetzner_Cloud_API returns a non-retryable client error (HTTP 4xx other than 429), THEN THE Hetzner_Connector SHALL immediately propagate the error to the caller without retrying
9. THE Hetzner_Connector SHALL enforce a request timeout of 30 seconds per individual API call to the Hetzner_Cloud_API

### Requirement 3: Server Lifecycle Management

**User Story:** As an admin, I want to manage the lifecycle of a user's Hetzner server, so that I can start, stop, or delete servers as needed.

#### Acceptance Criteria

1. WHEN an Admin requests to stop a user's server, THE Provisioning_Service SHALL send a shutdown action to the Hetzner_Cloud_API and update the Server_Record status to "stopping"
2. WHEN an Admin requests to start a user's server, THE Provisioning_Service SHALL send a power_on action to the Hetzner_Cloud_API and update the Server_Record status to "initializing" until the polling mechanism confirms the server is "running"
3. WHEN an Admin requests to delete a user's server, THE Provisioning_Service SHALL update the Server_Record status to "deleting", remove all associated app_instance records for that server's workspace, send a delete request to the Hetzner_Cloud_API, and upon successful deletion remove the Server_Record from the database
4. WHILE a server action (stop, start, or delete) is in progress, THE Platform SHALL reject any subsequent stop, start, or delete request on the same server until the current action completes or a timeout of 5 minutes elapses, whichever comes first
5. THE Provisioning_Service SHALL poll the Hetzner_Cloud_API for server status changes at an interval no greater than 15 seconds and update the Server_Record within 30 seconds of a state transition
6. IF the Hetzner_Cloud_API returns an error during a stop, start, or delete action, THEN THE Provisioning_Service SHALL set the Server_Record status to "error", preserve the previous server state data, and return an error response indicating the failed action and the reason
7. IF a server action does not complete within 5 minutes, THEN THE Platform SHALL release the action lock on that server, set the Server_Record status to "error", and allow the Admin to retry the action

### Requirement 4: Server Status Visibility

**User Story:** As a user, I want to see the status of my Hetzner server, so that I know whether my infrastructure is ready for deployments.

#### Acceptance Criteria

1. WHEN an Approved_User requests their server status, THE Platform SHALL return the current Server_Status, IPv4 address, and server type from the Server_Record
2. WHEN an Approved_User requests their server status AND the cached Server_Record status was last updated more than 60 seconds ago, THE Platform SHALL query the Hetzner_Cloud_API for live status and update the Server_Record before returning the response
3. WHEN the server status returned is "running", THE Platform SHALL include a deployment readiness indicator showing the server is ready for application deployments
4. WHEN the server status returned is "initializing", THE Platform SHALL include an indicator showing the server is being prepared and is not yet available for deployments
5. WHEN the server status returned is "stopping", "off", "deleting", "error", or "unknown", THE Platform SHALL include an indicator showing the server is unavailable for deployments along with the current Server_Status value
6. IF the Approved_User has no Server_Record, THEN THE Platform SHALL return a response indicating no server is provisioned for the user
7. IF the Hetzner_Cloud_API is unreachable or returns an error during a live status refresh, THEN THE Platform SHALL return the cached Server_Record data and indicate that the status may be stale

### Requirement 5: Application Deployment to Hetzner Server

**User Story:** As an approved user, I want to deploy applications from the app catalog onto my Hetzner server, so that I can use them on my dedicated infrastructure.

#### Acceptance Criteria

1. WHEN an Approved_User selects an application from the App_Catalog for deployment, THE Platform SHALL verify the user's server status is "running" before initiating deployment
2. WHEN deployment is initiated, THE Platform SHALL connect to the user's Hetzner server via SSH within 30 seconds and execute the application deployment procedure, which SHALL complete within 120 seconds of initiation
3. WHEN deployment completes successfully, THE Platform SHALL create an app_instance record with status "running", the Access_Link pointing to the application on the user's server, the memory allocation, and the deployment timestamp
4. IF the user's server status is not "running", THEN THE Platform SHALL reject the deployment request with an error message indicating the current server status and that the server must be in "running" state
5. IF the SSH connection to the Hetzner server fails or times out, THEN THE Platform SHALL mark the deployment as "error", record the connection failure reason, and remove any partially created deployment resources
6. IF the Approved_User requests deployment of an application that is already deployed (status not "stopped") in their workspace, THEN THE Platform SHALL reject the request with an error message indicating the application is already deployed
7. IF the deployment procedure does not complete within 120 seconds, THEN THE Platform SHALL mark the deployment as "error", terminate the deployment process, and remove any partially created deployment resources

### Requirement 6: Access Link Generation

**User Story:** As an approved user, I want to access my deployed applications via a link, so that I can use them in my browser.

#### Acceptance Criteria

1. WHEN an application is deployed successfully and a platform domain is configured (via the `DOMAIN` environment variable), THE Platform SHALL generate an Access_Link using the format `https://{app_name}-{workspace_slug}.{domain}`
2. WHEN an application is deployed successfully and no platform domain is configured, THE Platform SHALL generate an Access_Link using the format `http://{server_ipv4}:{application_port}` where application_port is the port exposed by the application's container (range 1024–65535)
3. WHERE a platform domain is configured, THE Platform SHALL create a DNS A record pointing the application subdomain (`{app_name}-{workspace_slug}.{domain}`) to the user's server IPv4 address within 60 seconds of successful deployment
4. WHEN an Approved_User requests their deployed applications list, THE Platform SHALL return each application's Access_Link along with its current deployment status (deploying, running, stopped, or error)
5. IF DNS A record creation fails, THEN THE Platform SHALL store a direct IP-based Access_Link using the format `http://{server_ipv4}:{application_port}` and indicate to the user that the application is accessible via IP address only
6. WHEN an Access_Link is generated, THE Platform SHALL persist the link in the app_instance record so that subsequent list requests return the stored link without regeneration

### Requirement 7: Server Provisioning Database Schema

**User Story:** As a developer, I want a database schema to track Hetzner server state, so that the platform can reliably manage server-to-user associations.

#### Acceptance Criteria

1. THE Platform SHALL store Server_Records with fields: id (UUID, primary key, auto-generated), workspace_id (UUID, foreign key to workspaces.id, NOT NULL, ON DELETE CASCADE), hetzner_server_id (integer, nullable, UNIQUE), server_name (VARCHAR(255), NOT NULL), ipv4_address (VARCHAR(45), nullable), ipv6_address (VARCHAR(45), nullable), server_type (VARCHAR(100), NOT NULL), status (server_status enum, NOT NULL), location (VARCHAR(100), NOT NULL), created_at (TIMESTAMP, NOT NULL, default NOW()), and updated_at (TIMESTAMP, NOT NULL, default NOW())
2. THE Platform SHALL enforce a one-to-one relationship between a workspace and a Server_Record using a UNIQUE constraint on workspace_id, ensuring each user has at most one Hetzner server
3. THE Platform SHALL use a PostgreSQL migration numbered 006 to create the hetzner_servers table, following the existing migration file naming convention (e.g., 006_hetzner_servers.sql)
4. WHEN a Server_Record is created, THE Platform SHALL set the initial status to "provisioning" and allow hetzner_server_id, ipv4_address, and ipv6_address to remain NULL until the Hetzner_Cloud_API returns server details
5. THE Platform SHALL define server_status as a PostgreSQL enum type with values: provisioning, initializing, running, stopping, off, deleting, error
6. THE Platform SHALL create indexes on workspace_id, hetzner_server_id, and status columns of the hetzner_servers table to support efficient lookups

### Requirement 8: Admin Approval Workflow Extension

**User Story:** As an admin, I want the user approval process to include server provisioning options, so that I can control when and how servers are provisioned.

#### Acceptance Criteria

1. WHEN an Admin views pending users, THE Platform SHALL display users whose status is "pending_approval" (registered but not yet approved or rejected) with their registration date and email, paginated with a maximum of 100 users per page
2. WHEN an Admin approves a user, THE Platform SHALL create a workspace for the user using a slug derived from the user's email local part (lowercased, non-alphanumeric characters replaced with hyphens, truncated to 63 characters) if the user does not already have a workspace, then trigger server provisioning via the Provisioning_Service
3. WHEN an Admin approves a user, THE Platform SHALL assign the user a default Server_Type from the `HETZNER_DEFAULT_SERVER_TYPE` environment variable and update the user's status to "approved"
4. THE Platform SHALL expose the admin approval endpoint at `POST /api/admin/users/:userId/approve` and require the requesting user to have the "admin" role
5. IF the user already has a Server_Record with status "provisioning", "initializing", "running", "stopping", or "off", THEN THE Platform SHALL skip provisioning and return success with the existing server details (server ID, IPv4 address, status, and server type)
6. IF the userId does not correspond to an existing user or the user's status is not "pending_approval", THEN THE Platform SHALL reject the request with an error indicating the user cannot be approved
7. IF workspace creation fails during the approval process, THEN THE Platform SHALL not proceed with server provisioning and SHALL return an error indicating workspace creation failed while preserving the user's "pending_approval" status

### Requirement 9: Configuration and Environment

**User Story:** As a platform operator, I want to configure Hetzner integration settings via environment variables, so that I can manage API credentials and defaults without code changes.

#### Acceptance Criteria

1. THE Platform SHALL read the Hetzner API token from the `HETZNER_API_TOKEN` environment variable at startup and use it for all Hetzner_Cloud_API requests for the lifetime of the process
2. THE Platform SHALL read the default server type from the `HETZNER_DEFAULT_SERVER_TYPE` environment variable, defaulting to "cx22" if not set
3. THE Platform SHALL read the default server location from the `HETZNER_DEFAULT_LOCATION` environment variable, defaulting to "nbg1" if not set
4. THE Platform SHALL read the default server image from the `HETZNER_DEFAULT_IMAGE` environment variable, defaulting to "ubuntu-22.04" if not set
5. IF the `HETZNER_API_TOKEN` environment variable is not set or is an empty string, THEN THE Platform SHALL log a warning at startup and disable all Hetzner provisioning endpoints, returning HTTP 503 with an error message indicating that Hetzner integration is not configured
6. THE Platform SHALL read the SSH key name from the `HETZNER_SSH_KEY_NAME` environment variable, defaulting to "default" if not set
7. IF `HETZNER_DEFAULT_SERVER_TYPE`, `HETZNER_DEFAULT_LOCATION`, or `HETZNER_DEFAULT_IMAGE` environment variables contain empty strings, THEN THE Platform SHALL treat them as not set and apply their respective default values

### Requirement 10: Server Bootstrap and Initial Setup

**User Story:** As a platform operator, I want newly provisioned Hetzner servers to be automatically configured with Docker and a reverse proxy, so that they are ready to host deployed applications without manual intervention.

#### Acceptance Criteria

1. WHEN a Hetzner server reaches "running" status after provisioning, THE Provisioning_Service SHALL connect to the server via SSH using the configured SSH key (referenced by `HETZNER_SSH_KEY_NAME`) with a connection timeout of 30 seconds and up to 3 retry attempts with 10-second intervals
2. THE bootstrap script SHALL install Docker Engine and Docker Compose on the server and verify the installation by confirming the Docker daemon is responsive
3. THE bootstrap script SHALL install and configure Traefik as a reverse proxy for routing traffic to deployed application containers
4. THE bootstrap script SHALL configure automatic TLS certificate provisioning via Let's Encrypt for application subdomains
5. THE bootstrap script SHALL create a directory structure for application deployments including directories for application volumes, application configuration, and reverse proxy configuration
6. WHEN the bootstrap script completes successfully (Docker daemon responsive and reverse proxy accepting connections), THE Provisioning_Service SHALL update the Server_Record status from "initializing" to "running"
7. IF the bootstrap script fails (non-zero exit code or verification checks fail), THEN THE Provisioning_Service SHALL update the Server_Record status to "error" and store up to 10,000 characters of the failure output in the Server_Record for Admin review
8. IF the bootstrap script does not complete within 5 minutes of server reaching "running" status on the Hetzner side, THEN THE Provisioning_Service SHALL terminate the bootstrap process, update the Server_Record status to "error", and store a timeout indication in the failure output for Admin review

### Requirement 11: Build, Deployment, and Verification

**User Story:** As a platform operator, I want a complete build and deployment guide for an Ubuntu machine, so that I can set up the backend with PostgreSQL, Docker, seed data, and verify each build step.

#### Acceptance Criteria

1. THE Platform SHALL provide a deployment guide documenting the installation of Node.js (>=20), PostgreSQL (>=14), and Docker (>=24) on Ubuntu 22.04 or later, with each installation step verifiable by a version-check command that returns a non-empty version string
2. THE Platform SHALL produce a production build via `npm run build` that compiles TypeScript to the `dist/` directory, completing with exit code 0 and generating a `dist/server.js` entry point file
3. WHEN the production build completes with exit code 0, THE Platform SHALL pass all unit and property-based tests via `npm test`, exiting with code 0 and reporting zero test failures in the output summary
4. THE Platform SHALL provide a database migration command (`npm run migrate`) that executes all pending SQL migration files in sequential order, creating the required schema tables and printing "All migrations completed successfully" on success, or exiting with code 1 on failure
5. THE Platform SHALL provide a `.env.example` file listing all required environment variables (DATABASE_URL, JWT_SECRET, PORT, NODE_ENV, DOCKER_SOCKET_PATH, DOMAIN, ACME_EMAIL, LLM_API_KEY, LLM_API_URL) with placeholder values and inline comments describing each variable's purpose
6. WHEN the migration command executes the seed migration, THE Platform SHALL populate the app_catalog table with exactly 2 default entries (Twenty CRM and Chatwoot), each specifying app_name, docker_image, and memory_mb allocation
7. WHEN Docker is installed on the deployment machine, THE Platform SHALL attempt to connect to the Docker daemon via the configured socket path at startup, logging a success or failure message to stdout within 10 seconds of server start
8. THE Platform SHALL document the separation of frontend (Hostinger) and backend (AWS) deployment, specifying that the backend CORS configuration permits cross-origin requests from the designated frontend origin
9. WHEN the backend is fully deployed and operational, THE Platform SHALL respond to a GET request on `/api/health` with HTTP 200 and a JSON body containing a `status` field set to "ok", confirming database connectivity and server availability
