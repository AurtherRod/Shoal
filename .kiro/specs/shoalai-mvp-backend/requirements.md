# Requirements Document

## Introduction

ShoalAI is a lightweight Platform-as-a-Service (PaaS) that enables users to deploy open-source business applications (such as Twenty CRM and Chatwoot) as isolated Docker Swarm services on a single 8GB RAM VPS. The platform provides a multi-tenant web dashboard where authenticated users can provision workspaces, deploy apps, and manage their lifecycle. All apps are routed via subdomains under `*.shoalai.cloud` using Traefik with automatic Let's Encrypt SSL, and share a central PostgreSQL database with schema-level isolation.

## Glossary

- **Platform**: The ShoalAI PaaS system running on a single VPS
- **Dashboard**: The React-based web UI that users interact with to manage their workspaces and apps
- **Backend_API**: The Node.js/Express REST service that handles authentication, workspace management, and orchestrator commands
- **Orchestrator**: Docker Swarm, responsible for scheduling and managing app containers on the VPS
- **Reverse_Proxy**: Traefik, responsible for routing subdomain traffic to the correct app container and provisioning TLS certificates
- **Central_Database**: The single shared PostgreSQL container serving all deployed apps via schema isolation
- **Workspace**: A logical grouping of resources belonging to a single authenticated user
- **App_Instance**: A deployed container representing one open-source application within a user's workspace
- **App_Catalog**: The curated list of supported open-source applications available for deployment (MVP: Twenty CRM, Chatwoot)
- **Schema_Isolation**: The practice of assigning each App_Instance its own PostgreSQL schema within the Central_Database to prevent data leakage between tenants
- **Shoal_Agent**: The core LLM orchestration service that executes actions and queries data across a user's active App_Instances
- **App_Connector**: A standardized API adapter or webhook consumer that normalizes data from specific open-source apps (like Twenty CRM or Chatwoot) into a unified format the Shoal_Agent can read

## Requirements

### Requirement 1: User Registration and Authentication

**User Story:** As a new user, I want to register and authenticate with the Platform, so that I can securely manage my own workspaces and apps.

#### Acceptance Criteria

1. WHEN a user submits a registration request with a valid email address and a password of at least 8 characters, THE Backend_API SHALL create a new user account and return a signed JWT authentication token
2. WHEN a user submits valid login credentials (email and password), THE Backend_API SHALL return a signed JWT authentication token that expires after 24 hours
3. IF a user submits a registration request with an invalid email format, a password shorter than 8 characters, or an email that is already registered, THEN THE Backend_API SHALL return an error message indicating the specific validation failure and a 400 Bad Request status code (or 409 Conflict for duplicate email)
4. IF a user submits invalid login credentials, THEN THE Backend_API SHALL return a 401 Unauthorized response with a generic error message that does not reveal whether the email or password was incorrect
5. THE Backend_API SHALL require a valid, non-expired authentication token for all endpoints except registration and login
6. IF a request is made with an expired or malformed authentication token, THEN THE Backend_API SHALL return a 401 Unauthorized response and the client must re-authenticate via the login endpoint

### Requirement 2: Workspace Provisioning

**User Story:** As an authenticated user, I want to create a workspace, so that I have an isolated environment to deploy and manage my apps.

#### Acceptance Criteria

1. WHEN an authenticated user requests workspace creation, THE Backend_API SHALL create a new Workspace associated with that user and return the Workspace's unique identifier, slug, and creation timestamp in the response
2. THE Backend_API SHALL assign each Workspace a unique identifier and a slug that is between 3 and 63 characters long, contains only lowercase alphanumeric characters and hyphens, does not start or end with a hyphen, and is unique across all Workspaces
3. WHEN a workspace is created, THE Backend_API SHALL create a corresponding isolated schema in the Central_Database for that Workspace
4. IF workspace creation fails at any step, THEN THE Backend_API SHALL roll back all previously created resources for that request (including any Workspace record and database schema) and return an error message indicating the failure reason
5. IF an authenticated user who already owns a Workspace requests creation of another Workspace, THEN THE Backend_API SHALL reject the request with an error message indicating the one-Workspace-per-user limit
6. THE Backend_API SHALL enforce a maximum of one Workspace per user during the MVP phase

### Requirement 3: App Catalog Retrieval

**User Story:** As an authenticated user, I want to browse the available app catalog, so that I can choose which application to deploy.

#### Acceptance Criteria

1. WHEN an authenticated user requests the app catalog, THE Backend_API SHALL return the list of supported applications, where each entry includes the application name, a text description of no more than 200 characters, and the estimated memory consumption expressed in megabytes (MB)
2. THE Backend_API SHALL include Twenty CRM and Chatwoot in the App_Catalog for MVP, each with a non-zero memory estimate expressed as a whole number of megabytes
3. IF the app catalog cannot be loaded, THEN THE Backend_API SHALL return an error response indicating that the catalog is temporarily unavailable
4. WHEN an authenticated user requests the app catalog, THE Backend_API SHALL include the available remaining memory budget in megabytes so that the user can determine whether a given app can be deployed

### Requirement 4: App Deployment

**User Story:** As an authenticated user, I want to deploy an app from the catalog into my workspace, so that I can use that application via a dedicated subdomain.

#### Acceptance Criteria

1. WHEN an authenticated user requests deployment of a supported app into a Workspace they own, THE Backend_API SHALL instruct the Orchestrator to create a new Docker Swarm service for that App_Instance
2. WHEN deploying an App_Instance, THE Backend_API SHALL configure the app container to connect to the Central_Database using the Workspace's isolated schema
3. WHEN deploying an App_Instance, THE Backend_API SHALL register a subdomain route (e.g., `{app}-{workspace}.shoalai.cloud`) with the Reverse_Proxy
4. THE Backend_API SHALL apply the memory limit defined in the App_Catalog entry for that application to each App_Instance service to prevent any single container from exhausting VPS resources
5. IF the VPS does not have sufficient available memory to deploy the requested app, THEN THE Backend_API SHALL reject the deployment request with an error message indicating resource exhaustion and the amount of memory currently available
6. WHEN deployment completes successfully within 120 seconds of the deployment request, THE Backend_API SHALL return the App_Instance status and its assigned subdomain URL to the user
7. THE Backend_API SHALL prevent duplicate deployments of the same app within a single Workspace
8. IF deployment fails after the Orchestrator service has been created (e.g., container fails to start or subdomain registration fails), THEN THE Backend_API SHALL remove the partially-created service from the Orchestrator, return an error message indicating the failure reason, and leave no orphaned resources
9. IF an authenticated user requests deployment of an app that is not in the App_Catalog, THEN THE Backend_API SHALL reject the request with an error message indicating the app is not supported
10. IF deployment does not complete within 120 seconds, THEN THE Backend_API SHALL cancel the deployment, remove any partially-created resources, and return an error message indicating a deployment timeout
11. WHEN deploying an App_Instance, THE Backend_API SHALL instruct the Orchestrator to mount a dedicated, isolated persistent directory (Docker Volume) on the host VPS mapped specifically to the user's workspace ID (e.g., /var/lib/shoal/volumes/{workspace_id}/{app_name})

### Requirement 5: App Lifecycle Management

**User Story:** As an authenticated user, I want to stop, restart, and monitor my deployed apps, so that I can manage server resources and recover from issues.

#### Acceptance Criteria

1. WHEN an authenticated user requests to stop an App_Instance that is currently running, THE Backend_API SHALL instruct the Orchestrator to scale the service to zero replicas and update the App_Instance state to "stopped"
2. WHEN an authenticated user requests to restart an App_Instance that is currently running, THE Backend_API SHALL instruct the Orchestrator to restart the service and retain the App_Instance state as "running" once the restart completes
3. WHEN an authenticated user requests to restart an App_Instance that is currently stopped, THE Backend_API SHALL instruct the Orchestrator to scale the service to one replica and update the App_Instance state to "running"
4. WHEN an authenticated user requests the status of an App_Instance, THE Backend_API SHALL query the Orchestrator and return the current state (running, stopped, error) and current memory usage in megabytes
5. IF an Orchestrator command fails, THEN THE Backend_API SHALL return an error message indicating the failure reason to the user and preserve the App_Instance's previously recorded state without modification
6. IF a user requests to stop an App_Instance that is already stopped, THEN THE Backend_API SHALL return a response indicating the instance is already stopped without issuing a command to the Orchestrator
7. THE Backend_API SHALL only allow users to manage App_Instances within their own Workspace
8. WHEN an authenticated user requests the logs of an App_Instance, THE Backend_API SHALL fetch the stdout/stderr log streams from the Orchestrator (Docker Swarm service logs) for that specific container
9. THE Backend_API SHALL truncate the returned logs to the most recent 200 lines or 50KB of data to minimize memory consumption on the API server, and ensure no data from other workspaces is leaked

### Requirement 6: Subdomain Routing and TLS

**User Story:** As a user accessing a deployed app, I want traffic to my app's subdomain to be automatically routed and encrypted, so that I can use the app securely without manual configuration.

#### Acceptance Criteria

1. THE Reverse_Proxy SHALL route incoming HTTPS requests on `*.shoalai.cloud` to the correct App_Instance container by matching the subdomain pattern `{app}-{workspace}` to the corresponding registered service
2. THE Reverse_Proxy SHALL automatically provision Let's Encrypt TLS certificates for each registered subdomain and renew them before expiry so that certificates remain valid without manual intervention
3. WHEN an App_Instance is stopped, THE Reverse_Proxy SHALL return a 503 Service Unavailable response for that subdomain
4. WHEN a request arrives for an unregistered subdomain, THE Reverse_Proxy SHALL return a 404 Not Found response
5. THE Reverse_Proxy SHALL redirect all HTTP requests to HTTPS using a 301 permanent redirect
6. IF TLS certificate provisioning or renewal fails for a subdomain, THEN THE Reverse_Proxy SHALL continue serving requests using the existing valid certificate if available, or return a 503 response if no valid certificate exists
7. IF an App_Instance container does not respond within 30 seconds, THEN THE Reverse_Proxy SHALL return a 504 Gateway Timeout response for that subdomain

### Requirement 7: Central Database Multi-Tenancy

**User Story:** As the Platform operator, I want all apps to share a single PostgreSQL instance with schema-level isolation, so that memory is conserved and data is kept separate between tenants.

#### Acceptance Criteria

1. THE Central_Database SHALL maintain one dedicated schema per Workspace to isolate tenant data
2. WHEN an App_Instance is deployed, THE Backend_API SHALL create the required database tables within the Workspace's schema
3. IF table creation fails during App_Instance deployment, THEN THE Backend_API SHALL roll back any partially created objects within the schema, abort the deployment, and return an error message indicating the database setup failure
4. WHEN a Workspace is created, THE Backend_API SHALL generate a unique database role with privileges restricted to that Workspace's schema only, preventing cross-schema access
5. IF a Workspace is deleted, THEN THE Backend_API SHALL terminate all active connections to the Workspace's schema-scoped role, drop the associated schema, and revoke its credentials from the Central_Database
6. THE Central_Database SHALL enforce a maximum of 10 connections per schema-scoped role to prevent any single tenant from exhausting database connections

### Requirement 8: Resource Management and Memory Constraints

**User Story:** As the Platform operator, I want the system to enforce strict memory budgets, so that the 8GB VPS remains stable under load.

#### Acceptance Criteria

1. THE Backend_API SHALL reserve a fixed memory allocation of no more than 2048 MB for Platform infrastructure (Orchestrator, Reverse_Proxy, Central_Database, Backend_API) and only allow app deployments within the remaining memory budget, calculated as total usable RAM (8192 MB) minus the infrastructure reservation
2. THE Backend_API SHALL track cumulative memory usage of all running App_Instances based on their configured memory limits from the App_Catalog and reject new deployments that would cause the total allocated app memory to exceed the available memory budget
3. WHILE total VPS memory usage exceeds 90% of 8192 MB, THE Backend_API SHALL reject new deployment requests and return a capacity-exceeded error indicating current usage and available headroom
4. THE Orchestrator SHALL enforce per-service memory limits as specified in the App_Catalog so that any App_Instance exceeding its configured memory limit is terminated by the Orchestrator rather than causing out-of-memory conditions for the entire VPS
5. IF the Orchestrator terminates an App_Instance for exceeding its memory limit, THEN THE Backend_API SHALL update the App_Instance status to "error", reclaim that instance's memory allocation from the tracked budget, and make the freed capacity available for new deployments
6. THE Backend_API SHALL expose a platform health endpoint reporting current infrastructure memory reservation, total memory allocated to App_Instances, available remaining capacity in MB, and the number of running App_Instances
7. IF the Backend_API cannot query memory usage from the Orchestrator, THEN THE Backend_API SHALL reject new deployment requests until memory data is available and return an error indicating that resource verification is temporarily unavailable

### Requirement 9: App Uninstallation

**User Story:** As an authenticated user, I want to uninstall an app from my workspace, so that I can free up resources for other deployments.

#### Acceptance Criteria

1. WHEN an authenticated user requests uninstallation of an App_Instance within their own Workspace, THE Backend_API SHALL remove the Docker Swarm service from the Orchestrator within 30 seconds
2. WHEN an App_Instance is uninstalled, THE Backend_API SHALL remove the subdomain route from the Reverse_Proxy configuration
3. WHEN an App_Instance is uninstalled, THE Backend_API SHALL drop the app-specific tables from the Workspace schema in the Central_Database
4. IF uninstallation fails at any cleanup step (Orchestrator service removal, Reverse_Proxy route removal, or Central_Database table drop), THEN THE Backend_API SHALL return an error message indicating the failed step to the user and mark the App_Instance as "removal-pending"
5. WHEN uninstallation completes successfully, THE Backend_API SHALL update the Workspace to reflect the freed memory capacity
6. IF an authenticated user requests uninstallation of an App_Instance that belongs to a different user's Workspace, THEN THE Backend_API SHALL reject the request with an authorization error
7. WHEN an App_Instance is uninstalled, THE Backend_API SHALL safely archive the app's persistent volume to an encrypted backup directory (or S3) before purging the local directory, ensuring accidental deletions do not result in catastrophic loss of user business assets

### Requirement 10: AI Agent Interconnectivity and Context Execution

**User Story:** As an authenticated user, I want the Shoal Agent to safely access data across my deployed apps, so that I can ask business questions and automate workflows through a single chat interface.

#### Acceptance Criteria

1. WHEN an App_Instance is successfully deployed, THE Backend_API SHALL automatically provision credentials/API keys for that specific app and register its App_Connector with the Shoal_Agent
2. THE Shoal_Agent SHALL only be permitted to query App_Connectors belonging to the authenticated user's specific Workspace. Cross-tenant AI queries SHALL be strictly blocked at the routing layer
3. WHEN a user submits a prompt to the Shoal_Agent, THE Backend_API SHALL analyze which apps are currently running in the workspace, fetch schema contexts or recent event logs via the relevant App_Connectors, and inject them into the LLM context window
4. IF a user prompts the Shoal_Agent to query an app that is currently "stopped" or "uninstalled," THEN THE Shoal_Agent SHALL return a response informing the user that the specific application must be started to retrieve its data
5. THE Backend_API SHALL enforce an AI token/credit budget per workspace, rejecting agent requests if the workspace has exceeded its daily runtime credit limit
