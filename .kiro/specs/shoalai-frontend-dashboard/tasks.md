# Implementation Plan: ShoalAI Frontend Dashboard

## Overview

This plan implements the ShoalAI Frontend Dashboard as a React + Vite + TypeScript + Tailwind CSS application within a monorepo structure. The work begins by restructuring the repository into `backend/` and `frontend/` directories with npm workspaces, then scaffolds the frontend app, builds the infrastructure layer (API client, stores, theme), implements customer-facing features, and finishes with the admin dashboard.

## Tasks

- [x] 1. Restructure repository into monorepo with npm workspaces
  - [x] 1.1 Create `backend/` directory and move all backend source files
    - Move `src/`, `tests/`, `migrations/`, `package.json`, `tsconfig.json`, `jest.config.ts`, `dist/` into `backend/`
    - Verify all relative import paths within backend remain valid (no changes needed)
    - _Requirements: 1.2, 1.7, 1.8_

  - [x] 1.2 Create root `package.json` with npm workspaces configuration
    - Create root `package.json` with `"workspaces": ["backend", "frontend"]`
    - Add workspace scripts: `dev:backend`, `dev:frontend`, `build`, `test`
    - Ensure `Dockerfile`, `docker-compose.yml`, `.gitignore`, `.env.example`, `scripts/` remain at root
    - _Requirements: 1.7, 1.8_

  - [x] 1.3 Update `Dockerfile` and `docker-compose.yml` for new monorepo paths
    - Update Dockerfile build context and COPY paths to reference `backend/` directory
    - Update docker-compose.yml volume mounts to use `backend/` paths
    - _Requirements: 1.8_

- [x] 2. Scaffold frontend application with Vite + React + TypeScript + Tailwind
  - [x] 2.1 Initialize frontend project with Vite and React-TypeScript template
    - Create `frontend/` directory with `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`
    - Configure `@vitejs/plugin-react` plugin
    - Set `"strict": true` in `tsconfig.json`
    - Add `index.html` entry point with inline theme script to prevent FOUC
    - Create `src/main.tsx` and `src/App.tsx` skeleton
    - Add `frontend/.env.example` with `VITE_API_BASE_URL`
    - _Requirements: 1.1, 1.3, 1.4_

  - [x] 2.2 Configure Tailwind CSS with custom design tokens and theme system
    - Install Tailwind CSS, PostCSS, and Autoprefixer
    - Create `tailwind.config.ts` with custom color tokens (brand, surface, content, status), font family (Inter), glass-morphism utilities, and `darkMode: 'class'`
    - Create `postcss.config.js`
    - Create `src/styles/globals.css` with CSS custom properties for dark/light modes, Tailwind directives, and glass utility classes
    - _Requirements: 1.5, 14.1, 14.2, 14.5, 14.6, 14.7_

  - [x] 2.3 Configure React Router v6 with lazy-loaded routes
    - Install `react-router-dom`
    - Set up `BrowserRouter` in `App.tsx` with route definitions for all pages
    - Configure `React.lazy()` and dynamic `import()` for all route components
    - Add `Suspense` boundaries with loading fallback
    - _Requirements: 1.6_

  - [x] 2.4 Install and configure Vitest, React Testing Library, and fast-check
    - Install `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`, `fast-check`, `msw`
    - Create `vitest.config.ts` with jsdom environment and setup files
    - Create `tests/setup.ts` with testing-library matchers
    - Create `tests/property/`, `tests/unit/`, and `tests/integration/` directories
    - _Requirements: 1.1_

- [x] 3. Checkpoint - Verify monorepo and frontend scaffold
  - Ensure `npm install` from root installs all workspace dependencies
  - Ensure `npm run build` in `frontend/` produces `frontend/dist/` without errors
  - Ensure backend tests still pass from `backend/` directory
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement infrastructure layer (API Client, Stores, Types)
  - [x] 4.1 Create TypeScript interfaces for all API request/response types
    - Create `frontend/src/types/api.ts` with interfaces: `AuthResponse`, `Workspace`, `CatalogEntry`, `AppInstance`, `AppStatus`, `AppLogs`, `AgentPromptRequest`, `AgentResponse`, `HealthResponse`, `APIError`, `AdminUser`, `AuditEvent`, `ChatMessage`, `Toast`
    - _Requirements: 16.7_

  - [x] 4.2 Implement the API Client module with fetch wrapper and retry logic
    - Create `frontend/src/lib/apiClient.ts` with `ApiClient` class
    - Implement `get`, `post`, `put`, `delete` methods with typed generics
    - Implement Bearer token attachment from Auth Store for all requests
    - Implement `AbortController`-based 30-second request timeout
    - Implement exponential backoff retry (1s base, max 3 retries) for network errors/timeouts
    - On 401: clear Auth Store and redirect to login, no retry
    - On 4xx (non-401): throw error with response body immediately, no retry
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5_

  - [x] 4.3 Write property tests for API Client
    - **Property 1: JWT Bearer token attachment**
    - **Property 2: 401 response triggers immediate logout**
    - **Property 23: Exponential backoff retry timing**
    - **Property 24: Non-401 client errors surfaced without retry**
    - **Validates: Requirements 2.3, 2.4, 16.1, 16.2, 16.3, 16.4, 16.5**

  - [x] 4.4 Implement client-side validation utilities
    - Create `frontend/src/lib/validators.ts`
    - Implement `validateEmail`: accepts iff exactly one `@` with non-empty local and domain parts
    - Implement `validatePassword`: accepts iff 8-128 characters
    - Implement `validateWorkspaceSlug`: accepts iff 3-63 chars, lowercase alphanumeric + hyphens, no leading/trailing hyphen
    - Implement `validateAgentPrompt`: accepts iff non-empty after trim and at most 2000 chars
    - Implement `validateCatalogEntry`: validates name (1-100), description (1-200), memory (positive int), docker_image (1-255), image_tag (1-100)
    - _Requirements: 2.7, 3.3, 8.2, 11.2, 11.3_

  - [x] 4.5 Write property tests for validators
    - **Property 4: Email and password validation**
    - **Property 7: Workspace slug validation**
    - **Property 14: Agent prompt input validation**
    - **Property 18: Catalog form validation rules**
    - **Validates: Requirements 2.7, 3.3, 8.2, 11.2, 11.3**

  - [x] 4.6 Implement Zustand stores (Auth, Theme, Notification)
    - Create `frontend/src/stores/authStore.ts` - JWT stored in memory only (not localStorage/sessionStorage), login/register/logout actions
    - Create `frontend/src/stores/themeStore.ts` - dark/light mode with localStorage persistence under `shoalai-theme` key, toggle action applies class to html element
    - Create `frontend/src/stores/notificationStore.ts` - toast queue with max 3 visible, auto-dismiss after 5s, addToast/removeToast actions
    - _Requirements: 2.1, 2.2, 2.6, 2.10, 14.3, 14.4, 15.7, 16.6_

  - [x] 4.7 Write property tests for Auth, Theme, and Notification stores
    - **Property 6: JWT stored exclusively in memory**
    - **Property 21: Theme preference round-trip persistence**
    - **Property 22: Toast notification queue maximum**
    - **Validates: Requirements 2.10, 14.3, 14.4, 15.7**

  - [x] 4.8 Implement Zustand stores (Workspace, Chat)
    - Create `frontend/src/stores/workspaceStore.ts` - workspace CRUD, app lifecycle actions (deploy, stop, restart, uninstall), health data fetch, optimistic updates with rollback on failure
    - Create `frontend/src/stores/chatStore.ts` - message history (max 100, remove oldest when exceeded), sendPrompt action, typing indicator state, credit exhaustion state, session persistence
    - _Requirements: 3.1, 3.2, 3.4, 5.2, 6.2, 6.3, 7.2, 8.1, 8.2, 8.3, 8.7, 16.6_

  - [x] 4.9 Write property tests for Chat Store
    - **Property 13: Agent message history bounded at 100 messages**
    - **Property 15: Chat session persistence across navigation**
    - **Validates: Requirements 8.1, 8.7**

  - [x] 4.10 Create shared constants and route path definitions
    - Create `frontend/src/lib/constants.ts` with all route paths, API endpoint paths, config values (timeout, max retries, page sizes)
    - Create `frontend/src/lib/errorMessages.ts` - map backend error codes to user-friendly messages, utility to extract only `message` field from API errors
    - _Requirements: 16.1, 2.8_

- [x] 5. Checkpoint - Verify infrastructure layer
  - Ensure all property tests pass for API client, validators, and stores
  - Ensure TypeScript compiles without errors
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement shared UI components and layout shell
  - [x] 6.1 Create primitive UI components
    - Create `frontend/src/components/ui/Button.tsx` - variants (primary with gradient, secondary, danger, ghost), sizes, disabled state, loading spinner
    - Create `frontend/src/components/ui/Input.tsx` - text input with label, inline error message, focus ring using accent color
    - Create `frontend/src/components/ui/Badge.tsx` - StatusBadge with color mapping for running/stopped/error/deploying/removal-pending
    - Create `frontend/src/components/ui/Card.tsx` - glass-morphism card with backdrop blur and translucent backgrounds
    - Create `frontend/src/components/ui/ProgressBar.tsx` - MemoryBar showing used/total with percentage calculation
    - _Requirements: 14.6, 14.7, 6.1, 12.2_

  - [x] 6.2 Write property tests for ProgressBar and StatusBadge
    - **Property 19: Memory utilization percentage calculation**
    - **Property 10: App instance card renders all required fields with correct status**
    - **Validates: Requirements 12.2, 6.1**

  - [x] 6.3 Create feedback components (Toast, Loading, Error, Empty states)
    - Create `frontend/src/components/feedback/ToastContainer.tsx` - renders notification queue from store, max 3 visible, auto-dismiss 5s
    - Create `frontend/src/components/feedback/LoadingState.tsx` - skeleton cards and spinner variants
    - Create `frontend/src/components/feedback/ErrorState.tsx` - error message with retry button
    - Create `frontend/src/components/feedback/EmptyState.tsx` - title, description, optional action button
    - _Requirements: 15.4, 15.5, 15.6, 15.7_

  - [x] 6.4 Create dialog components
    - Create `frontend/src/components/dialogs/ConfirmDialog.tsx` - modal overlay with title, message, confirm/cancel buttons, variant (danger/info)
    - _Requirements: 5.1, 7.1, 7.6_

  - [x] 6.5 Implement Navigation Shell layout (Sidebar, TopBar, Breadcrumbs)
    - Create `frontend/src/components/layout/NavigationShell.tsx` - persistent layout with sidebar, top bar, and route outlet
    - Create `frontend/src/components/layout/Sidebar.tsx` - collapsible sidebar with nav links (Dashboard, Catalog, Workspace, Agent, Admin section if admin role), logout button
    - Create `frontend/src/components/layout/TopBar.tsx` - logo, breadcrumbs, theme toggle button, user profile
    - Create `frontend/src/components/layout/Breadcrumbs.tsx` - auto-generated from current route hierarchy
    - Responsive: sidebar collapses to hamburger menu overlay below 768px viewport width
    - Auto-close hamburger menu on route navigation
    - _Requirements: 15.1, 15.2, 15.3_

  - [x] 6.6 Implement ProtectedRoute guard and route wiring in App.tsx
    - Create `frontend/src/components/guards/ProtectedRoute.tsx` - redirects to `/login` if no valid token in Auth Store
    - Create `frontend/src/components/guards/AdminRoute.tsx` - redirects to `/dashboard` if user role is not `admin`
    - Wire all routes in `App.tsx` with proper guards, lazy loading, NavigationShell layout
    - _Requirements: 2.5, 1.6_

  - [x] 6.7 Write property test for route protection
    - **Property 3: Route guard enforces authentication**
    - **Validates: Requirements 2.5**

- [x] 7. Implement authentication pages
  - [x] 7.1 Implement Login page
    - Create `frontend/src/pages/auth/LoginPage.tsx`
    - Email and password form fields with inline validation (300ms debounce on blur)
    - Submit calls `authStore.login()`, handles success (redirect to /dashboard) and error (display only API error message)
    - Handle 401 invalid credentials error display
    - Link to register page
    - _Requirements: 2.2, 2.7, 2.8_

  - [x] 7.2 Implement Register page
    - Create `frontend/src/pages/auth/RegisterPage.tsx`
    - Email and password form fields with inline validation (300ms debounce on blur)
    - Submit calls `authStore.register()`, handles success (redirect to /dashboard) and error
    - Handle 409 Conflict: display message that email is already registered
    - Display only `message` field from API error responses, never expose `code` or `details`
    - Link to login page
    - _Requirements: 2.1, 2.7, 2.8, 2.9_

  - [x] 7.3 Write property test for error message isolation
    - **Property 5: API error display shows only message field**
    - **Validates: Requirements 2.8**

- [x] 8. Implement Customer Dashboard pages
  - [x] 8.1 Implement Dashboard page (workspace overview)
    - Create `frontend/src/pages/customer/DashboardPage.tsx`
    - If no workspace: display EmptyState with "Create Workspace" button
    - If workspace exists: display workspace slug, creation date, deployed apps summary, memory usage bar (used/available from health endpoint)
    - Quick action links to Catalog and Agent Chat
    - Loading/Error states while fetching workspace data
    - _Requirements: 3.1, 3.4, 3.7, 15.4, 15.5, 15.6_

  - [x] 8.2 Implement workspace creation flow
    - Add workspace creation form/dialog with slug input and inline validation
    - Validate slug format (3-63 chars, lowercase alphanumeric + hyphens, no leading/trailing hyphen)
    - Submit POST to `/api/workspaces`, handle success (display new workspace)
    - Handle 409 Conflict (slug taken): display inline error
    - Handle other errors: Toast notification
    - _Requirements: 3.2, 3.3, 3.5, 3.6_

  - [x] 8.3 Implement App Catalog page
    - Create `frontend/src/pages/customer/CatalogPage.tsx`
    - Fetch catalog from GET `/api/catalog` and display as CatalogCard grid
    - Show skeleton loading cards while fetching
    - Each card displays app name, description, memory_mb
    - Disable deploy button when app memory_mb exceeds available capacity
    - Deploy button click initiates deployment flow
    - Error state with retry button if catalog fails to load
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 8.4 Write property tests for catalog card
    - **Property 9: Deploy button disabled when memory insufficient**
    - **Property 8: Catalog card renders all required fields**
    - **Validates: Requirements 4.2, 4.4**

  - [x] 8.5 Implement App Deployment flow
    - Create deployment confirmation dialog showing app name and memory requirement
    - On confirm: POST to `/api/workspaces/:wsId/apps` with app name
    - Display progress indicator with "may take up to 2 minutes" message
    - Disable further deploy actions while deployment in progress
    - On success: Toast with subdomain URL, update workspace view with new app
    - Handle 422 (insufficient memory): display error with available amount
    - Handle 409 (already deployed): display specific message
    - Handle other errors: Toast notification
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x] 8.6 Implement Workspace page (deployed apps management)
    - Create `frontend/src/pages/customer/WorkspacePage.tsx`
    - Display each deployed app as AppCard: name, color-coded status badge, subdomain URL (clickable link), memory usage in MB
    - Action buttons per card: Stop (for running), Restart (for stopped/running), View Logs, Uninstall
    - Disable action buttons while lifecycle action in progress, show loading on affected card
    - On lifecycle failure: Toast notification, restore previous status display (optimistic rollback)
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.7, 6.8_

  - [x] 8.7 Write property tests for app lifecycle UI behavior
    - **Property 11: Lifecycle action disables buttons during processing**
    - **Property 12: Lifecycle failure preserves previous status**
    - **Validates: Requirements 6.7, 6.8**

  - [x] 8.8 Implement App Logs viewer
    - Create `frontend/src/pages/customer/AppLogsPage.tsx` (or modal within WorkspacePage)
    - Fetch logs from GET `/api/workspaces/:wsId/apps/:appId/logs`
    - Display stdout/stderr in scrollable, monospace-font container (up to 200 lines)
    - Show EmptyState if logs response is empty
    - _Requirements: 6.5, 6.6_

  - [x] 8.9 Implement App Uninstallation flow
    - Confirmation dialog: app name, warning about data archival and permanent removal, confirm/cancel buttons
    - On confirm: DELETE to `/api/workspaces/:wsId/apps/:appId`, show loading on card, disable buttons
    - On success: remove app card, Toast confirming removal with app name, re-fetch health to update memory display
    - On failure: Toast with error message, restore app card to previous state
    - On cancel: dismiss dialog, no action
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

- [x] 9. Checkpoint - Verify customer dashboard features
  - Ensure all customer-facing pages render correctly with mock data
  - Ensure all property tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement Agent Chat interface
  - [x] 10.1 Implement Agent Chat page
    - Create `frontend/src/pages/customer/AgentChatPage.tsx`
    - Scrollable message history with visual distinction between user and agent messages
    - Max 100 messages displayed (oldest removed when exceeded)
    - EmptyState with guidance text when no messages exist
    - Input field with send button, validate prompt (non-empty after trim, max 2000 chars)
    - On submit: POST to `/api/workspaces/:wsId/agent/prompt`, show typing indicator, disable send button
    - On response: append to history, display data sources as labeled tags below response text
    - Handle 429 (credit exhausted): non-dismissible inline message, disable input field
    - Handle stopped-app error: message identifying stopped app with link to Workspace view
    - Handle timeout (60s) or network error: re-enable send, remove typing indicator, show retry option
    - Persist message history in client state for session (survives navigation within same tab)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8_

  - [x] 10.2 Write property tests for Agent Chat
    - **Property 13: Agent message history bounded at 100 messages**
    - **Property 14: Agent prompt input validation**
    - **Validates: Requirements 8.1, 8.2**

- [x] 11. Implement Admin Dashboard pages
  - [x] 11.1 Implement Admin Overview page
    - Create `frontend/src/pages/admin/AdminOverviewPage.tsx`
    - Summary cards: total users, total workspaces, total deployed apps, total running instances
    - Platform health metrics from GET `/api/health`: infrastructure memory, allocated, available, running instances
    - Memory utilization progress bar (used/total with percentage)
    - List of 20 most recent activity events (type, email, timestamp, resource)
    - Auto-refresh metrics every 30 seconds with "last refreshed" timestamp
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x] 11.2 Implement Admin User Management page
    - Create `frontend/src/pages/admin/AdminUsersPage.tsx`
    - Paginated table (20 per page): email, registration date, workspace status, account status
    - Page navigation controls (prev/next)
    - Search field filtering by email (filter executes after 3+ characters entered, EmptyState when no matches)
    - Click user row to expand: workspace slug, deployed apps with statuses, memory consumption
    - Disable user button with confirmation dialog, update row on success
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

  - [x] 11.3 Write property tests for pagination and search filter
    - **Property 16: Pagination correctness**
    - **Property 17: Search filter minimum character threshold**
    - **Validates: Requirements 10.1, 10.4**

  - [x] 11.4 Implement Admin Catalog Management page
    - Create `frontend/src/pages/admin/AdminCatalogPage.tsx`
    - Table of all catalog entries: app name, description, memory, Docker image, image tag
    - Add-app form with inline validation (name 1-100, description 1-200, memory positive int, image 1-255, tag 1-100)
    - Edit entry inline (description, memory, image, tag) with save action
    - Remove entry with confirmation dialog and DELETE request
    - Toast notifications on success/failure of create, update, delete actions
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [x] 11.5 Implement Admin Resource Monitoring page
    - Create `frontend/src/pages/admin/AdminResourcesPage.tsx`
    - Paginated table (20 per page): workspace slug, owner email, deployed app count, total memory allocated, status
    - Platform memory utilization progress bar (used/available/percentage)
    - Click workspace row to expand: detailed resource breakdown per app (name, memory, status, uptime)
    - Error state with retry button if data fails to load
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

  - [x] 11.6 Write property test for memory utilization display
    - **Property 19: Memory utilization percentage calculation**
    - **Validates: Requirements 12.2**

  - [x] 11.7 Implement Admin Logs and Audit Trail page
    - Create `frontend/src/pages/admin/AdminLogsPage.tsx`
    - Paginated list (25 per page) of audit events in reverse chronological order: event type, user email, workspace slug, timestamp, details
    - Filter controls: event type dropdown (deployment, uninstall, login, register, lifecycle), date range pickers (start/end)
    - Text search field for filtering by email or workspace slug (apply on submit)
    - When any filter changes: reset pagination to page 1, display only matching events
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

  - [x] 11.8 Write property tests for audit filtering and pagination reset
    - **Property 20: Audit event filtering**
    - **Property 16: Pagination correctness (filter resets to page 1)**
    - **Validates: Requirements 13.2, 13.3, 13.4**

- [x] 12. Checkpoint - Verify admin dashboard features
  - Ensure all admin pages render correctly with mock data
  - Ensure all property tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Integration wiring, error boundaries, and final polish
  - [x] 13.1 Add React Error Boundary for unhandled rendering errors
    - Create top-level Error Boundary component wrapping the app
    - Display full-page fallback with "Reload" button on unhandled crashes
    - _Requirements: 15.6_

  - [x] 13.2 Wire Vite proxy for local development
    - Configure `vite.config.ts` proxy to forward `/api` requests to `http://localhost:3000` during local dev
    - Verify frontend can communicate with backend in development mode
    - _Requirements: 16.1_

  - [x] 13.3 Implement custom hooks for polling and debounce
    - Create `frontend/src/hooks/usePolling.ts` - configurable interval polling hook used by Admin Overview (30s)
    - Create `frontend/src/hooks/useDebounce.ts` - debounce hook for search inputs
    - _Requirements: 9.4, 10.4_

  - [x] 13.4 Write integration tests for key user flows
    - Auth flow: register -> login -> redirect to dashboard
    - Deployment flow: browse catalog -> deploy -> workspace update
    - Lifecycle flow: stop app -> restart -> view logs
    - Use MSW for API mocking at the network level
    - _Requirements: 2.1, 2.2, 5.1, 5.4, 6.2, 6.3, 6.5_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Run full test suite from frontend directory
  - Verify production build succeeds without errors
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The backend code requires NO import path modifications - only its directory location changes
- All frontend code uses TypeScript in strict mode
- Zustand is used for state management (no Context providers needed)
- The API client is a custom fetch wrapper (no axios dependency)
- Vitest is the test runner (aligned with Vite toolchain)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4"] },
    { "id": 4, "tasks": ["4.1", "4.10"] },
    { "id": 5, "tasks": ["4.2", "4.4"] },
    { "id": 6, "tasks": ["4.3", "4.5", "4.6"] },
    { "id": 7, "tasks": ["4.7", "4.8"] },
    { "id": 8, "tasks": ["4.9", "6.1"] },
    { "id": 9, "tasks": ["6.2", "6.3", "6.4"] },
    { "id": 10, "tasks": ["6.5", "6.6"] },
    { "id": 11, "tasks": ["6.7", "7.1", "7.2"] },
    { "id": 12, "tasks": ["7.3", "8.1", "8.2"] },
    { "id": 13, "tasks": ["8.3", "8.5"] },
    { "id": 14, "tasks": ["8.4", "8.6"] },
    { "id": 15, "tasks": ["8.7", "8.8", "8.9"] },
    { "id": 16, "tasks": ["10.1"] },
    { "id": 17, "tasks": ["10.2", "11.1", "11.2"] },
    { "id": 18, "tasks": ["11.3", "11.4", "11.5"] },
    { "id": 19, "tasks": ["11.6", "11.7"] },
    { "id": 20, "tasks": ["11.8"] },
    { "id": 21, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 22, "tasks": ["13.4"] }
  ]
}
```
