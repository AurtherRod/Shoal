# Requirements Document

## Introduction

ShoalAI Frontend Dashboard is a React.js single-page application that provides two distinct interfaces: a Customer Dashboard for end users (solopreneurs, freelancers, small teams) to manage their workspaces, deploy apps, and interact with the AI Agent; and an Admin Dashboard for the platform operator to monitor system health, manage users, and administer the app catalog. The frontend communicates with the existing ShoalAI Backend API over HTTPS and follows a modern, professional SaaS design aesthetic matching the shoalai.cloud brand identity.

The project adopts a monorepo structure with `backend/` and `frontend/` directories, where the frontend is built with React.js, Vite, TypeScript, Tailwind CSS, and React Router.

## Glossary

- **Frontend_App**: The React.js single-page application served to the browser, responsible for rendering the Customer and Admin dashboards
- **Customer_Dashboard**: The authenticated user-facing interface for workspace management, app deployment, lifecycle management, and AI Agent chat
- **Admin_Dashboard**: The platform operator interface for monitoring system health, managing users, administering the app catalog, and viewing audit logs
- **API_Client**: The frontend module responsible for making HTTP requests to the Backend_API, handling authentication headers, and processing responses
- **Auth_Store**: The client-side state module that stores the JWT token, user profile, and authentication status
- **Theme_System**: The frontend module providing dark/light mode switching, color tokens, and design system primitives
- **Workspace_View**: The UI screen displaying a user's workspace details, deployed apps, and available actions
- **App_Catalog_View**: The UI screen listing all available applications from the App_Catalog with memory requirements and install actions
- **Agent_Chat_View**: The UI screen providing a conversational interface to the Shoal_Agent
- **Navigation_Shell**: The persistent layout component containing the sidebar, top bar, breadcrumbs, and main content area
- **Loading_State**: A visual indicator shown while asynchronous data is being fetched from the Backend_API
- **Error_State**: A visual indicator shown when an API request fails, displaying an actionable error message
- **Empty_State**: A visual indicator shown when a view has no data to display, providing guidance on next steps
- **Toast_Notification**: A temporary overlay message informing the user of operation success or failure

## Requirements

### Requirement 1: Monorepo Project Structure

**User Story:** As a developer, I want the project restructured into a monorepo with separate backend and frontend directories, so that both codebases can coexist with clear separation of concerns.

#### Acceptance Criteria

1. THE Frontend_App SHALL reside in a `frontend/` directory at the repository root, containing its own `package.json`, `tsconfig.json`, and `vite.config.ts` configuration files
2. THE Backend_API source code SHALL reside in a `backend/` directory at the repository root, preserving its existing `package.json`, `tsconfig.json`, `jest.config.ts`, all `src/`, `tests/`, and `migrations/` directories, and all source files without modification to import paths
3. THE Frontend_App SHALL use Vite as the build tool with the `@vitejs/plugin-react` plugin and TypeScript support configured, such that running `npm run build` in the `frontend/` directory produces a production bundle in `frontend/dist/` without errors
4. THE Frontend_App SHALL use TypeScript in strict mode (`"strict": true` in `tsconfig.json`) for all source files
5. THE Frontend_App SHALL use Tailwind CSS as the primary styling framework with a custom theme configuration that extends the default theme with the color tokens defined by the Theme_System in Requirement 14
6. THE Frontend_App SHALL use React Router v6 for client-side routing with lazy-loaded route components using `React.lazy()` and dynamic `import()` syntax
7. THE repository root SHALL contain a `package.json` with npm workspaces configured to reference both `backend/` and `frontend/` directories, enabling dependency installation from the root via a single `npm install` command
8. THE repository root SHALL retain shared configuration files (`Dockerfile`, `docker-compose.yml`, `.gitignore`, `.env.example`, and `scripts/` directory) that are not specific to either the backend or frontend package

### Requirement 2: Authentication Flow

**User Story:** As a user, I want to register and log in through the frontend, so that I can access my dashboard securely.

#### Acceptance Criteria

1. WHEN a user submits the registration form with a valid email and password (minimum 8 characters, maximum 128 characters), THE Frontend_App SHALL send a POST request to `/api/auth/register` and store the returned JWT token and user profile in the Auth_Store
2. WHEN a user submits the login form with valid credentials, THE Frontend_App SHALL send a POST request to `/api/auth/login` and store the returned JWT token and user profile in the Auth_Store
3. THE API_Client SHALL attach the stored JWT token as a Bearer token in the Authorization header for all requests to protected Backend_API endpoints
4. IF the Backend_API returns a 401 Unauthorized response to any request, THEN THE Frontend_App SHALL clear the Auth_Store and redirect the user to the login page without retrying the failed request
5. WHILE no JWT token exists in the Auth_Store or the stored JWT token has passed its expiration time, THE Frontend_App SHALL redirect any attempt to access protected routes to the login page
6. WHEN a user clicks the logout button, THE Frontend_App SHALL clear the JWT token from the Auth_Store and redirect to the login page
7. THE Frontend_App SHALL validate email format (containing exactly one @ symbol with non-empty local and domain parts) and password length (minimum 8 characters, maximum 128 characters) on the client side before submitting the form, and display inline validation errors for non-compliant fields within 300 milliseconds of the user leaving the field or submitting the form
8. IF the Backend_API returns a validation or authentication error during registration or login, THEN THE Frontend_App SHALL display the `message` field from the error response to the user without exposing the `code` or `details` fields from the error payload
9. IF the Backend_API returns a 409 Conflict response during registration, THEN THE Frontend_App SHALL display a message indicating that the email address is already registered
10. THE Auth_Store SHALL store the JWT token only in application memory state (not in localStorage or sessionStorage) so that the token is cleared when the browser tab is closed

### Requirement 3: Workspace Management

**User Story:** As an authenticated user, I want to create and view my workspace, so that I have a dedicated environment for deploying apps.

#### Acceptance Criteria

1. WHEN an authenticated user who does not have a workspace navigates to the dashboard, THE Customer_Dashboard SHALL display an Empty_State with a prompt and button to create a new workspace
2. WHEN an authenticated user submits the workspace creation form with a valid slug (3–63 characters, lowercase alphanumeric and hyphens, not starting or ending with a hyphen), THE Frontend_App SHALL send a POST request to `/api/workspaces` and display the newly created workspace details upon success
3. THE Frontend_App SHALL validate the workspace slug format on the client side before submitting and display inline validation errors for non-compliant slugs
4. WHEN an authenticated user who has a workspace navigates to the dashboard, THE Customer_Dashboard SHALL send a GET request to `/api/workspaces/:id` and display the workspace details including slug, creation date, and deployed apps summary
5. IF workspace creation fails with a 409 Conflict (slug taken), THEN THE Frontend_App SHALL display an inline error indicating the slug is already in use
6. IF workspace creation fails for any other reason, THEN THE Frontend_App SHALL display a Toast_Notification with the error message returned by the Backend_API
7. THE Customer_Dashboard SHALL display the current memory usage and available capacity (in MB) for the workspace based on data from the Backend_API health endpoint

### Requirement 4: App Catalog Browsing

**User Story:** As an authenticated user, I want to browse available apps in the catalog, so that I can decide which application to deploy.

#### Acceptance Criteria

1. WHEN an authenticated user navigates to the App_Catalog_View, THE Frontend_App SHALL send a GET request to `/api/catalog` and display the list of available applications
2. THE App_Catalog_View SHALL display each catalog entry as a card showing the application name, description, and memory requirement in megabytes
3. THE App_Catalog_View SHALL display a Loading_State (skeleton cards) while the catalog data is being fetched
4. THE App_Catalog_View SHALL visually indicate whether the user has sufficient available memory to deploy each app by comparing the app's memory requirement against the available capacity, disabling the deploy button when insufficient
5. WHEN a user clicks the deploy button on a catalog entry that has sufficient memory, THE Frontend_App SHALL initiate the app deployment flow for that application
6. IF the catalog cannot be loaded, THEN THE App_Catalog_View SHALL display an Error_State with a descriptive error message and a retry button

### Requirement 5: App Deployment

**User Story:** As an authenticated user, I want to deploy an app from the catalog into my workspace, so that I can start using it.

#### Acceptance Criteria

1. WHEN a user clicks deploy on a catalog app, THE Frontend_App SHALL display a confirmation dialog showing the app name and memory requirement before proceeding
2. WHEN the user confirms app deployment, THE Frontend_App SHALL send a POST request to `/api/workspaces/:wsId/apps` with the selected app name and display a Loading_State indicating deployment is in progress
3. WHILE deployment is in progress, THE Frontend_App SHALL display a progress indicator with a message informing the user that deployment may take up to 2 minutes, and disable further deploy actions
4. WHEN the Backend_API returns a successful deployment response, THE Frontend_App SHALL display a Toast_Notification with the app's subdomain URL and update the workspace view to show the new app instance
5. IF the Backend_API returns a resource exhaustion error (422), THEN THE Frontend_App SHALL display an error message indicating insufficient memory and the amount currently available
6. IF the Backend_API returns a duplicate deployment error (409), THEN THE Frontend_App SHALL display a message informing the user that the app is already deployed in this workspace
7. IF deployment fails for any other reason, THEN THE Frontend_App SHALL display a Toast_Notification with the error message and no changes to the workspace view

### Requirement 6: App Lifecycle Management

**User Story:** As an authenticated user, I want to stop, restart, and monitor my deployed apps, so that I can manage resources and resolve issues.

#### Acceptance Criteria

1. THE Workspace_View SHALL display each deployed app instance as a card showing its name, status (running, stopped, error) with a color-coded badge, subdomain URL as a clickable link, and memory usage in MB
2. WHEN a user clicks the stop button on a running app instance, THE Frontend_App SHALL send a POST request to `/api/workspaces/:wsId/apps/:appId/stop` and update the app status to "stopped" upon success
3. WHEN a user clicks the restart button on a stopped or running app instance, THE Frontend_App SHALL send a POST request to `/api/workspaces/:wsId/apps/:appId/restart` and update the app status to "running" upon success
4. WHEN a user clicks the view status button on an app instance, THE Frontend_App SHALL send a GET request to `/api/workspaces/:wsId/apps/:appId` and display the current status and memory usage
5. WHEN a user clicks the view logs button on an app instance, THE Frontend_App SHALL send a GET request to `/api/workspaces/:wsId/apps/:appId/logs` and display the log output (up to 200 lines) in a scrollable, monospace-font container
6. IF the logs response is empty, THEN THE Frontend_App SHALL display an Empty_State indicating no logs are available yet
7. WHILE a lifecycle action (stop, restart) is in progress, THE Frontend_App SHALL disable the action buttons for that app instance and display a Loading_State on the affected card
8. IF a lifecycle action fails, THEN THE Frontend_App SHALL display a Toast_Notification with the error message and restore the previous status display

### Requirement 7: App Uninstallation

**User Story:** As an authenticated user, I want to uninstall an app from my workspace, so that I can free up resources.

#### Acceptance Criteria

1. WHEN a user clicks the uninstall button on an app instance, THE Frontend_App SHALL display a confirmation dialog stating the app name, warning that all app data will be archived and the app will be permanently removed, and requiring the user to confirm or cancel
2. WHEN the user confirms uninstallation, THE Frontend_App SHALL send a DELETE request to `/api/workspaces/:wsId/apps/:appId` and display a Loading_State on the affected app card during the operation, with action buttons disabled
3. WHEN the Backend_API returns a successful uninstallation response, THE Frontend_App SHALL remove the app card from the Workspace_View and display a Toast_Notification confirming removal that includes the uninstalled app name
4. IF uninstallation fails, THEN THE Frontend_App SHALL display a Toast_Notification with an error message indicating which cleanup step failed and restore the app card to its previous state
5. WHEN uninstallation completes successfully, THE Frontend_App SHALL update the available memory capacity display by re-fetching data from the Backend_API health endpoint
6. WHEN the user clicks cancel in the uninstallation confirmation dialog, THE Frontend_App SHALL dismiss the dialog and take no further action

### Requirement 8: AI Agent Chat Interface

**User Story:** As an authenticated user, I want to interact with the Shoal Agent through a chat interface, so that I can ask business questions and automate workflows across my deployed apps.

#### Acceptance Criteria

1. THE Agent_Chat_View SHALL display a scrollable message history with visual distinction between user messages and agent responses, showing a maximum of 100 messages and displaying an Empty_State with guidance text when no messages exist
2. WHEN a user submits a prompt in the Agent_Chat_View, THE Frontend_App SHALL send a POST request to `/api/workspaces/:wsId/agent/prompt` with the message text, where the message must be a non-empty string of no more than 2000 characters
3. WHILE the agent is processing a prompt, THE Frontend_App SHALL display a typing indicator and disable the send button until a response is received or 60 seconds have elapsed
4. WHEN the Backend_API returns an agent response, THE Frontend_App SHALL append the response to the message history and display the data sources referenced in the response as labeled tags below the response text
5. IF the Backend_API returns a credit budget exceeded error (HTTP 429), THEN THE Agent_Chat_View SHALL display a non-dismissible inline message informing the user that the daily AI credit limit has been reached and disable the input field
6. IF the Backend_API returns an error indicating a required app is stopped, THEN THE Agent_Chat_View SHALL display a message identifying the stopped app by name and providing a link to navigate to the Workspace_View to start it
7. THE Agent_Chat_View SHALL persist the message history for the current browser session in client-side state so that navigating away and returning within the same session preserves the conversation
8. IF the agent prompt request times out after 60 seconds or returns a network error, THEN THE Agent_Chat_View SHALL re-enable the send button, remove the typing indicator, and display an error message with a retry option

### Requirement 9: Admin Dashboard — System Overview

**User Story:** As the platform admin, I want an overview of all users, workspaces, and deployed apps, so that I can monitor platform usage at a glance.

#### Acceptance Criteria

1. WHEN the admin navigates to the Admin_Dashboard overview, THE Frontend_App SHALL display summary cards showing total registered users, total workspaces, total deployed app instances, and total running instances
2. THE Admin_Dashboard SHALL display current platform health metrics including infrastructure memory reservation (in MB), total memory allocated to apps (in MB), available capacity (in MB), and number of running instances sourced from the GET `/api/health` endpoint
3. THE Admin_Dashboard SHALL display a list of the 20 most recent activity events including user registrations, app deployments, and app lifecycle changes, each showing event type, user email, timestamp, and affected resource
4. THE Admin_Dashboard SHALL auto-refresh platform health metrics and summary cards every 30 seconds without requiring a manual page reload, and display a timestamp indicating when data was last refreshed

### Requirement 10: Admin Dashboard — User Management

**User Story:** As the platform admin, I want to view and manage user accounts, so that I can handle problematic accounts and monitor registration.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display a paginated table of all registered users showing email, registration date, workspace status, and account status, with 20 users per page and navigation controls to move between pages
2. WHEN the admin clicks a disable button on an active user row, THE Frontend_App SHALL display a confirmation dialog, and upon confirmation send a request to disable that user account and update the table row to reflect the disabled status
3. WHEN the admin clicks on a user row, THE Admin_Dashboard SHALL display the user's workspace details including workspace slug, deployed apps with their statuses, and total memory consumption in MB
4. THE Admin_Dashboard SHALL provide a search field that filters users by email address, executing the filter after the user has entered at least 3 characters, and displaying an Empty_State message when no users match the search

### Requirement 11: Admin Dashboard — App Catalog Management

**User Story:** As the platform admin, I want to manage the app catalog, so that I can add new supported applications, edit existing entries, and remove deprecated ones.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display a table of all app catalog entries showing app name, description, memory requirement, Docker image, and image tag
2. WHEN the admin submits the add-app form with a valid app name (1–100 characters), description (1–200 characters), memory requirement (integer greater than 0 in MB), Docker image (1–255 characters), and image tag (1–100 characters), THE Frontend_App SHALL send a POST request to the catalog endpoint and display the new entry in the table
3. IF the admin submits the add-app form with any field failing validation (empty, exceeding length limits, or non-positive memory), THEN THE Frontend_App SHALL display inline validation errors on the non-compliant fields without sending a request
4. WHEN the admin edits a catalog entry's description, memory requirement, Docker image, or image tag and saves changes, THE Frontend_App SHALL send a request to update the entry and reflect the changes in the table
5. WHEN the admin clicks the remove button on a catalog entry and confirms the action via a confirmation dialog, THE Frontend_App SHALL send a DELETE request to remove the entry from the catalog and remove the row from the table
6. IF a catalog management action (create, update, or delete) fails due to a Backend_API error, THEN THE Frontend_App SHALL display a Toast_Notification with an error message indicating which action failed

### Requirement 12: Admin Dashboard — Resource Monitoring

**User Story:** As the platform admin, I want to view resource usage per workspace, so that I can identify heavy consumers and plan capacity.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display a paginated table (20 rows per page) of all workspaces showing workspace slug, owner email, number of deployed apps, total memory allocated in MB, and workspace status
2. THE Admin_Dashboard SHALL display a progress bar of total platform memory utilization showing used memory in MB, available memory in MB, and the percentage utilized
3. WHEN the admin clicks on a workspace row, THE Admin_Dashboard SHALL display a detailed resource breakdown panel listing each deployed app's name, memory allocation in MB, status (running, stopped, deploying, error), and uptime duration
4. IF the resource data cannot be loaded, THEN THE Admin_Dashboard SHALL display an Error_State with an error message and a retry button

### Requirement 13: Admin Dashboard — System Logs and Audit Trail

**User Story:** As the platform admin, I want to view system logs and an audit trail, so that I can troubleshoot issues and track platform operations.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display a paginated list (25 events per page) of audit events in reverse chronological order, showing event type, user email, workspace slug, timestamp, and event details
2. THE Admin_Dashboard SHALL provide filter controls to narrow audit events by event type (deployment, uninstall, login, register, lifecycle action) and by date range with start and end date pickers
3. THE Admin_Dashboard SHALL provide a text search field to filter audit events by user email or workspace slug, applying the filter when the admin submits the query
4. WHEN filters are applied, THE Admin_Dashboard SHALL reset pagination to page 1 and display only the events matching all active filter criteria

### Requirement 14: Theme and Design System

**User Story:** As a user, I want a clean, modern, and professional interface with dark and light mode support, so that the platform feels trustworthy and is comfortable to use for extended periods.

#### Acceptance Criteria

1. THE Theme_System SHALL provide a dark mode and a light mode, each with a complete set of color tokens for backgrounds, surfaces, text, borders, and accent colors
2. THE Theme_System SHALL use a color palette of dark navy/slate backgrounds, white/light surface cards, and purple/blue accent colors consistent with the shoalai.cloud brand
3. WHEN the user toggles the theme switch, THE Frontend_App SHALL apply the selected mode across all visible components within a single render cycle and persist the preference in browser local storage under a defined key
4. THE Frontend_App SHALL load the persisted theme preference from local storage on application initialization and apply it before the first visible render to prevent a flash of the wrong mode
5. THE Frontend_App SHALL use a professional sans-serif typeface (Inter or equivalent) for all UI text with a typographic scale providing clear visual hierarchy
6. THE Frontend_App SHALL apply glass-morphism effects (backdrop blur, translucent backgrounds) to elevated surface components such as modals, dropdowns, and cards
7. THE Frontend_App SHALL apply gradient accents to primary action buttons and key brand elements

### Requirement 15: Responsive Layout and Navigation

**User Story:** As a user, I want the dashboard to work well on all screen sizes with intuitive navigation, so that I can manage my apps from any device.

#### Acceptance Criteria

1. THE Navigation_Shell SHALL include a collapsible sidebar for primary navigation, a top bar with user profile and theme toggle, and a breadcrumb trail indicating the current location within the route hierarchy
2. WHILE the viewport width is below 768 pixels, THE Navigation_Shell SHALL collapse the sidebar into a hamburger menu overlay and stack content vertically
3. WHEN the hamburger menu is open and the user navigates to a new route, THE Navigation_Shell SHALL automatically close the menu overlay
4. THE Frontend_App SHALL display Loading_State indicators (skeleton screens or spinners) while data is being fetched from the Backend_API, appearing within 100 milliseconds of the request being initiated
5. THE Frontend_App SHALL display contextual Empty_State illustrations and guidance text when a view contains no data (no workspace, no deployed apps, no logs, no audit events)
6. THE Frontend_App SHALL display Error_State components with an error message describing the failure and a retry button that re-initiates the failed request when clicked
7. THE Frontend_App SHALL display Toast_Notification components for transient success and error messages that auto-dismiss after 5 seconds, with a maximum of 3 toasts visible simultaneously

### Requirement 16: API Client and State Management

**User Story:** As a developer, I want a well-structured API client and state management layer, so that frontend components can reliably communicate with the backend and share state.

#### Acceptance Criteria

1. THE API_Client SHALL be a centralized module that constructs request URLs using a configurable base URL (environment variable), attaches the JWT token from the Auth_Store as a Bearer Authorization header, and parses JSON responses
2. THE API_Client SHALL implement automatic retry logic with exponential backoff (starting at 1 second) for network errors (connection failures, timeouts), retrying a maximum of 3 times before surfacing the error to the UI
3. THE API_Client SHALL enforce a request timeout of 30 seconds per individual request attempt, treating a timeout as a retriable network error
4. IF the API_Client receives a 401 response from any endpoint, THEN THE API_Client SHALL trigger a logout flow (clear Auth_Store, redirect to login) without retrying the request
5. IF the API_Client receives a 4xx response other than 401, THEN THE API_Client SHALL not retry and SHALL surface the error response body to the calling component
6. THE Frontend_App SHALL use a state management solution (React Context with reducers or Zustand) to manage global application state including authentication status, workspace data, and notification queue
7. THE API_Client SHALL provide TypeScript interfaces for all Backend_API request and response payloads to ensure type safety across the frontend codebase
