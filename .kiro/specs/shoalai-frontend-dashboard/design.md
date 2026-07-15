# Design Document: ShoalAI Frontend Dashboard

## Overview

The ShoalAI Frontend Dashboard is a React.js single-page application providing two role-based interfaces: a Customer Dashboard for workspace and app lifecycle management, and an Admin Dashboard for platform monitoring and administration. It communicates with the existing ShoalAI Backend API over HTTPS, uses JWT-based authentication stored in memory, and adopts a dark/light glassmorphism theme system consistent with the shoalai.cloud brand.

### Key Design Decisions

| Decision         | Choice                                      | Rationale                                                          |
| ---------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| Build Tool       | Vite + @vitejs/plugin-react                 | Fast HMR, native ESM, minimal config for React + TS                |
| Styling          | Tailwind CSS + CSS Variables                | Utility-first, theme-able via class strategy, small bundle         |
| Routing          | React Router v6                             | Lazy-loaded routes, nested layouts, data loaders                   |
| State Management | Zustand                                     | Lightweight (~1KB), no providers, works outside React tree         |
| HTTP Client      | Axios                                       | Interceptors for auth/retry, request cancellation, typed responses |
| Form Validation  | React Hook Form + Zod                       | Performant uncontrolled forms, type-safe schema validation         |
| Theme            | Tailwind `darkMode: 'class'` + CSS vars     | Instant switching, no FOUC, token reuse                            |
| Monorepo         | npm workspaces                              | Already in use, zero additional tooling                            |
| Testing          | Vitest + React Testing Library + fast-check | Vite-native runner, PBT for logic layers                           |

### Architecture Principles

1. **API-driven UI** — All data comes from the Backend API; the frontend holds no authoritative state.
2. **Optimistic updates with rollback** — Lifecycle actions update UI immediately, rollback on failure.
3. **Progressive loading** — Route-level code splitting, skeleton UIs, lazy imports minimize initial load.
4. **Type safety end-to-end** — TypeScript interfaces match Backend API response shapes exactly.

---

## Architecture

### High-Level Frontend Architecture

```mermaid
graph TB
    subgraph Browser["Browser (SPA)"]
        subgraph App["React App"]
            Router[React Router v6]
            Shell[Navigation Shell]

            subgraph Pages["Page Components"]
                Login[Login / Register]
                CustDash[Customer Dashboard]
                Catalog[App Catalog]
                Workspace[Workspace View]
                AgentChat[Agent Chat]
                AdminOverview[Admin Overview]
                AdminUsers[Admin Users]
                AdminCatalog[Admin Catalog Mgmt]
                AdminResources[Admin Resources]
                AdminLogs[Admin Audit Logs]
            end

            subgraph State["Zustand Stores"]
                AuthStore[Auth Store]
                WorkspaceStore[Workspace Store]
                CatalogStore[Catalog Store]
                NotifStore[Notification Store]
                ThemeStore[Theme Store]
                AgentStore[Agent/Chat Store]
            end

            subgraph Infra["Infrastructure Layer"]
                APIClient[API Client<br/>Axios + Interceptors]
                Validators[Zod Schemas]
            end
        end
    end

    subgraph Backend["Backend API (existing)"]
        AuthAPI[/api/auth/*]
        WsAPI[/api/workspaces/*]
        CatalogAPI[/api/catalog]
        AppsAPI[/api/workspaces/:wsId/apps/*]
        AgentAPI[/api/workspaces/:wsId/agent/*]
        HealthAPI[/api/health]
    end

    Router --> Shell
    Shell --> Pages
    Pages --> State
    State --> APIClient
    APIClient -->|HTTPS| Backend
```

### Routing Structure

```mermaid
graph TD
    Root["/"] --> PubLayout["Public Layout"]
    Root --> AuthLayout["Authenticated Layout (Shell)"]

    PubLayout --> LoginRoute["/login"]
    PubLayout --> RegisterRoute["/register"]

    AuthLayout --> DashRoute["/dashboard"]
    AuthLayout --> CatalogRoute["/catalog"]
    AuthLayout --> WorkspaceRoute["/workspace"]
    AuthLayout --> AppRoute["/workspace/apps/:appId"]
    AuthLayout --> AgentRoute["/agent"]

    AuthLayout --> AdminLayout["/admin/*"]
    AdminLayout --> AdminOverviewRoute["/admin"]
    AdminLayout --> AdminUsersRoute["/admin/users"]
    AdminLayout --> AdminCatalogRoute["/admin/catalog"]
    AdminLayout --> AdminResourcesRoute["/admin/resources"]
    AdminLayout --> AdminAuditRoute["/admin/audit"]
```

### Component Data Flow

```mermaid
sequenceDiagram
    participant Page as Route Page
    participant Store as Zustand Store
    participant Client as API Client (Axios)
    participant Backend as Backend API

    Page->>Store: Subscribe to state slice
    Page->>Store: Dispatch action (e.g., fetchWorkspace)
    Store->>Client: apiClient.get('/workspaces/:id')
    Client->>Client: Attach JWT from AuthStore
    Client->>Backend: GET /api/workspaces/:id
    Backend-->>Client: 200 { id, slug, ... }
    Client-->>Store: Return parsed response
    Store-->>Page: State update triggers re-render
    Page->>Page: Render workspace data

    Note over Client: On 401 → clear AuthStore → redirect /login
    Note over Client: On network error → retry with backoff (max 3)
```

---

## Components and Interfaces

### Monorepo File Structure

```
Shoal/
├── backend/                    # Existing backend (moved here)
│   ├── src/
│   ├── tests/
│   ├── migrations/
│   ├── package.json
│   ├── tsconfig.json
│   └── jest.config.ts
├── frontend/                   # New React app
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── main.tsx            # Entry point
│   │   ├── App.tsx             # Root component with Router
│   │   ├── routes/
│   │   │   ├── index.tsx       # Route definitions with lazy imports
│   │   │   ├── ProtectedRoute.tsx
│   │   │   └── AdminRoute.tsx
│   │   ├── layouts/
│   │   │   ├── PublicLayout.tsx
│   │   │   ├── AuthenticatedLayout.tsx  # Navigation Shell
│   │   │   └── AdminLayout.tsx
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   │   ├── LoginPage.tsx
│   │   │   │   └── RegisterPage.tsx
│   │   │   ├── customer/
│   │   │   │   ├── DashboardPage.tsx
│   │   │   │   ├── CatalogPage.tsx
│   │   │   │   ├── WorkspacePage.tsx
│   │   │   │   ├── AppDetailPage.tsx
│   │   │   │   └── AgentChatPage.tsx
│   │   │   └── admin/
│   │   │       ├── OverviewPage.tsx
│   │   │       ├── UsersPage.tsx
│   │   │       ├── CatalogManagementPage.tsx
│   │   │       ├── ResourcesPage.tsx
│   │   │       └── AuditPage.tsx
│   │   ├── components/
│   │   │   ├── ui/             # Design system primitives
│   │   │   │   ├── Button.tsx
│   │   │   │   ├── Card.tsx
│   │   │   │   ├── Input.tsx
│   │   │   │   ├── Badge.tsx
│   │   │   │   ├── Modal.tsx
│   │   │   │   ├── Toast.tsx
│   │   │   │   ├── Skeleton.tsx
│   │   │   │   ├── ProgressBar.tsx
│   │   │   │   ├── Table.tsx
│   │   │   │   ├── Pagination.tsx
│   │   │   │   └── EmptyState.tsx
│   │   │   ├── navigation/
│   │   │   │   ├── Sidebar.tsx
│   │   │   │   ├── TopBar.tsx
│   │   │   │   ├── Breadcrumbs.tsx
│   │   │   │   └── MobileMenu.tsx
│   │   │   ├── workspace/
│   │   │   │   ├── AppCard.tsx
│   │   │   │   ├── DeployConfirmDialog.tsx
│   │   │   │   ├── UninstallConfirmDialog.tsx
│   │   │   │   └── LogViewer.tsx
│   │   │   └── agent/
│   │   │       ├── ChatMessage.tsx
│   │   │       ├── ChatInput.tsx
│   │   │       └── TypingIndicator.tsx
│   │   ├── stores/
│   │   │   ├── authStore.ts
│   │   │   ├── workspaceStore.ts
│   │   │   ├── catalogStore.ts
│   │   │   ├── agentStore.ts
│   │   │   ├── notificationStore.ts
│   │   │   └── themeStore.ts
│   │   ├── services/
│   │   │   ├── apiClient.ts    # Axios instance with interceptors
│   │   │   └── validators.ts   # Zod schemas for form validation
│   │   ├── types/
│   │   │   ├── api.ts          # Request/response type interfaces
│   │   │   └── models.ts       # Frontend domain models
│   │   ├── hooks/
│   │   │   ├── useAuth.ts
│   │   │   ├── useWorkspace.ts
│   │   │   └── useToast.ts
│   │   └── styles/
│   │       └── globals.css     # Tailwind directives + CSS variables
│   ├── tests/
│   │   ├── property/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── setup.ts
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── postcss.config.js
│   └── vitest.config.ts
├── package.json                # Root workspaces config
├── docker-compose.yml
├── Dockerfile
├── .gitignore
├── .env.example
└── scripts/
```

### Component Hierarchy

```mermaid
graph TD
    App[App.tsx] --> Router[BrowserRouter]
    Router --> PublicLayout
    Router --> AuthenticatedLayout

    PublicLayout --> LoginPage
    PublicLayout --> RegisterPage

    AuthenticatedLayout --> Sidebar
    AuthenticatedLayout --> TopBar
    AuthenticatedLayout --> Breadcrumbs
    AuthenticatedLayout --> Outlet["Outlet (Page Content)"]

    Outlet --> DashboardPage
    Outlet --> CatalogPage
    Outlet --> WorkspacePage
    Outlet --> AppDetailPage
    Outlet --> AgentChatPage
    Outlet --> AdminLayout

    WorkspacePage --> AppCard
    AppCard --> StatusBadge["Status Badge"]
    AppCard --> ActionButtons["Stop/Restart/Logs/Uninstall"]

    CatalogPage --> CatalogCard
    CatalogCard --> DeployButton

    AgentChatPage --> ChatMessage
    AgentChatPage --> ChatInput
    AgentChatPage --> TypingIndicator
```

### Store Interfaces

```typescript
// stores/authStore.ts
interface AuthState {
  token: string | null;
  user: { id: string; email: string } | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

// stores/workspaceStore.ts
interface WorkspaceState {
  workspace: Workspace | null;
  apps: AppInstance[];
  isLoading: boolean;
  error: string | null;
  fetchWorkspace: (id: string) => Promise<void>;
  createWorkspace: (slug: string) => Promise<void>;
  deployApp: (appName: string) => Promise<void>;
  stopApp: (appId: string) => Promise<void>;
  restartApp: (appId: string) => Promise<void>;
  uninstallApp: (appId: string) => Promise<void>;
  fetchLogs: (appId: string) => Promise<LogResponse>;
}

// stores/catalogStore.ts
interface CatalogState {
  apps: CatalogEntry[];
  availableMemoryMb: number;
  isLoading: boolean;
  error: string | null;
  fetchCatalog: () => Promise<void>;
}

// stores/agentStore.ts
interface AgentState {
  messages: ChatMessage[];
  isProcessing: boolean;
  creditExhausted: boolean;
  sendPrompt: (wsId: string, message: string) => Promise<void>;
  clearHistory: () => void;
}

// stores/notificationStore.ts
interface NotificationState {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;
}

// stores/themeStore.ts
interface ThemeState {
  mode: "dark" | "light";
  toggle: () => void;
  initialize: () => void; // reads from localStorage
}
```

### API Client Architecture

```typescript
// services/apiClient.ts
import axios, {
  AxiosInstance,
  AxiosError,
  InternalAxiosRequestConfig,
} from "axios";

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

const apiClient: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30_000, // 30s per request attempt
  headers: { "Content-Type": "application/json" },
});

// Request interceptor: attach JWT
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: 401 handling + retry logic
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    // 401 → immediate logout, no retry
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = "/login";
      return Promise.reject(error);
    }

    // 4xx (non-401) → no retry, surface error
    if (
      error.response &&
      error.response.status >= 400 &&
      error.response.status < 500
    ) {
      return Promise.reject(error);
    }

    // Network error or 5xx → retry with exponential backoff
    const config = error.config as InternalAxiosRequestConfig & {
      _retryCount?: number;
    };
    config._retryCount = config._retryCount || 0;

    if (config._retryCount >= 3) {
      return Promise.reject(error);
    }

    config._retryCount += 1;
    const delay = Math.pow(2, config._retryCount - 1) * 1000; // 1s, 2s, 4s
    await new Promise((resolve) => setTimeout(resolve, delay));
    return apiClient(config);
  },
);
```

### Key Page Navigation Flow

```mermaid
stateDiagram-v2
    [*] --> Login: No token
    Login --> Register: Sign up link
    Register --> Login: Already have account
    Login --> Dashboard: Successful login

    Dashboard --> CreateWorkspace: No workspace exists
    CreateWorkspace --> Dashboard: Workspace created

    Dashboard --> Catalog: Browse apps
    Dashboard --> Workspace: View workspace

    Catalog --> DeployConfirm: Click deploy
    DeployConfirm --> Workspace: Deploy success

    Workspace --> AppDetail: Click app card
    AppDetail --> LogViewer: View logs
    Workspace --> UninstallConfirm: Click uninstall
    UninstallConfirm --> Workspace: Uninstall success

    Dashboard --> AgentChat: Open Agent

    Dashboard --> AdminOverview: Admin role
    AdminOverview --> AdminUsers: Users nav
    AdminOverview --> AdminCatalog: Catalog nav
    AdminOverview --> AdminResources: Resources nav
    AdminOverview --> AdminAudit: Audit nav
```

---

## Data Models

### TypeScript Interfaces (API Response Types)

```typescript
// types/api.ts

// --- Auth ---
interface AuthResponse {
  token: string;
  user: { id: string; email: string };
}

interface ApiError {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}

// --- Workspace ---
interface WorkspaceResponse {
  id: string;
  slug: string;
  db_schema_name: string;
  created_at: string;
}

// --- Catalog ---
interface CatalogEntry {
  app_name: string;
  description: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
}

interface CatalogResponse {
  apps: CatalogEntry[];
  available_memory_mb: number;
}

// --- App Instance ---
interface AppInstance {
  id: string;
  workspace_id: string;
  app_name: string;
  status: "deploying" | "running" | "stopped" | "error" | "removal-pending";
  subdomain_url: string;
  memory_limit_mb: number;
  deployed_at: string;
  updated_at: string;
}

interface DeployResponse {
  id: string;
  app_name: string;
  status: string;
  subdomain_url: string;
  memory_limit_mb: number;
}

interface AppStatusResponse {
  id: string;
  status: string;
  memoryUsageMb: number;
}

interface LogResponse {
  app_id: string;
  stdout: string;
  stderr: string;
}

// --- Agent ---
interface AgentPromptRequest {
  message: string;
}

interface AgentResponse {
  response: string;
  sources: string[];
  tokens_used: number;
}

// --- Health ---
interface HealthResponse {
  status: string;
  memory: {
    infrastructure_reserved_mb: number;
    total_allocated_to_apps_mb: number;
    available_capacity_mb: number;
    running_instances: number;
  } | null;
}

// --- Chat (Frontend-only model) ---
interface ChatMessage {
  id: string;
  role: "user" | "agent";
  content: string;
  sources?: string[];
  timestamp: number;
  error?: boolean;
}

// --- Toast ---
interface Toast {
  id: string;
  type: "success" | "error" | "info";
  message: string;
  createdAt: number;
}
```

### Validation Schemas (Zod)

```typescript
// services/validators.ts
import { z } from "zod";

export const emailSchema = z
  .string()
  .min(1, "Email is required")
  .email("Invalid email format");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const workspaceSlugSchema = z
  .string()
  .min(3, "Slug must be at least 3 characters")
  .max(63, "Slug must be at most 63 characters")
  .regex(
    /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/,
    "Slug must be lowercase alphanumeric with hyphens, cannot start/end with hyphen",
  );

export const agentPromptSchema = z
  .string()
  .min(1, "Message cannot be empty")
  .max(2000, "Message must be at most 2000 characters");

export const catalogEntrySchema = z.object({
  app_name: z.string().min(1).max(100),
  description: z.string().min(1).max(200),
  memory_mb: z.number().int().positive(),
  docker_image: z.string().min(1).max(255),
  image_tag: z.string().min(1).max(100),
});
```

---

## Theme and Design System Tokens

### Color Token System

The theme uses CSS custom properties mapped to Tailwind utility classes via the `class` dark mode strategy.

```css
/* styles/globals.css */
@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    /* Light Mode */
    --color-bg-primary: 248 250 252; /* slate-50 */
    --color-bg-secondary: 255 255 255; /* white */
    --color-surface: 255 255 255; /* white cards */
    --color-surface-elevated: 248 250 252; /* elevated panels */
    --color-text-primary: 15 23 42; /* slate-900 */
    --color-text-secondary: 71 85 105; /* slate-600 */
    --color-text-muted: 148 163 184; /* slate-400 */
    --color-border: 226 232 240; /* slate-200 */
    --color-border-focus: 139 92 246; /* violet-500 */
    --color-accent: 139 92 246; /* violet-500 */
    --color-accent-hover: 124 58 237; /* violet-600 */
    --color-success: 34 197 94; /* green-500 */
    --color-warning: 245 158 11; /* amber-500 */
    --color-error: 239 68 68; /* red-500 */
    --color-info: 59 130 246; /* blue-500 */

    /* Glass-morphism */
    --glass-bg: rgba(255, 255, 255, 0.7);
    --glass-blur: 12px;
    --glass-border: rgba(255, 255, 255, 0.2);

    /* Gradients */
    --gradient-primary: linear-gradient(135deg, #7c3aed, #3b82f6);
    --gradient-surface: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.8),
      rgba(248, 250, 252, 0.9)
    );
  }

  .dark {
    /* Dark Mode */
    --color-bg-primary: 15 23 42; /* slate-900 */
    --color-bg-secondary: 30 41 59; /* slate-800 */
    --color-surface: 30 41 59; /* slate-800 */
    --color-surface-elevated: 51 65 85; /* slate-700 */
    --color-text-primary: 248 250 252; /* slate-50 */
    --color-text-secondary: 203 213 225; /* slate-300 */
    --color-text-muted: 100 116 139; /* slate-500 */
    --color-border: 51 65 85; /* slate-700 */
    --color-border-focus: 167 139 250; /* violet-400 */
    --color-accent: 167 139 250; /* violet-400 */
    --color-accent-hover: 139 92 246; /* violet-500 */
    --color-success: 74 222 128; /* green-400 */
    --color-warning: 251 191 36; /* amber-400 */
    --color-error: 248 113 113; /* red-400 */
    --color-info: 96 165 250; /* blue-400 */

    /* Glass-morphism (dark) */
    --glass-bg: rgba(30, 41, 59, 0.7);
    --glass-blur: 12px;
    --glass-border: rgba(51, 65, 85, 0.3);

    /* Gradients (dark) */
    --gradient-primary: linear-gradient(135deg, #a78bfa, #60a5fa);
    --gradient-surface: linear-gradient(
      180deg,
      rgba(30, 41, 59, 0.8),
      rgba(15, 23, 42, 0.9)
    );
  }
}
```

### Tailwind Theme Extension

```typescript
// tailwind.config.ts
import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: "rgb(var(--color-bg-primary) / <alpha-value>)",
          secondary: "rgb(var(--color-bg-secondary) / <alpha-value>)",
        },
        surface: {
          DEFAULT: "rgb(var(--color-surface) / <alpha-value>)",
          elevated: "rgb(var(--color-surface-elevated) / <alpha-value>)",
        },
        content: {
          primary: "rgb(var(--color-text-primary) / <alpha-value>)",
          secondary: "rgb(var(--color-text-secondary) / <alpha-value>)",
          muted: "rgb(var(--color-text-muted) / <alpha-value>)",
        },
        border: {
          DEFAULT: "rgb(var(--color-border) / <alpha-value>)",
          focus: "rgb(var(--color-border-focus) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--color-accent) / <alpha-value>)",
          hover: "rgb(var(--color-accent-hover) / <alpha-value>)",
        },
        status: {
          success: "rgb(var(--color-success) / <alpha-value>)",
          warning: "rgb(var(--color-warning) / <alpha-value>)",
          error: "rgb(var(--color-error) / <alpha-value>)",
          info: "rgb(var(--color-info) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      fontSize: {
        display: ["3rem", { lineHeight: "1.1", fontWeight: "700" }],
        "heading-1": ["2rem", { lineHeight: "1.2", fontWeight: "700" }],
        "heading-2": ["1.5rem", { lineHeight: "1.3", fontWeight: "600" }],
        "heading-3": ["1.25rem", { lineHeight: "1.4", fontWeight: "600" }],
        body: ["1rem", { lineHeight: "1.5", fontWeight: "400" }],
        "body-sm": ["0.875rem", { lineHeight: "1.5", fontWeight: "400" }],
        caption: ["0.75rem", { lineHeight: "1.4", fontWeight: "400" }],
      },
      backdropBlur: {
        glass: "var(--glass-blur)",
      },
      boxShadow: {
        glass: "0 8px 32px rgba(0, 0, 0, 0.1)",
        "glass-dark": "0 8px 32px rgba(0, 0, 0, 0.3)",
      },
      borderRadius: {
        card: "1rem",
        button: "0.625rem",
        input: "0.5rem",
      },
      spacing: {
        sidebar: "16rem",
        "sidebar-sm": "4rem",
        topbar: "4rem",
      },
      animation: {
        "fade-in": "fadeIn 0.2s ease-out",
        "slide-up": "slideUp 0.3s ease-out",
        "pulse-subtle": "pulseSubtle 2s infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
```

### Status Badge Color Mapping

| Status          | Badge Style               | Tailwind Class                                            |
| --------------- | ------------------------- | --------------------------------------------------------- |
| running         | Green dot + label         | `bg-status-success/10 text-status-success`                |
| stopped         | Amber dot + label         | `bg-status-warning/10 text-status-warning`                |
| error           | Red dot + label           | `bg-status-error/10 text-status-error`                    |
| deploying       | Blue dot + animated pulse | `bg-status-info/10 text-status-info animate-pulse-subtle` |
| removal-pending | Gray dot + label          | `bg-content-muted/10 text-content-muted`                  |

### Glass-morphism Component Pattern

```tsx
// Example: Card with glassmorphism
<div
  className="
  rounded-card p-6
  bg-[var(--glass-bg)]
  backdrop-blur-glass
  border border-[var(--glass-border)]
  shadow-glass dark:shadow-glass-dark
"
>
  {children}
</div>
```

### Gradient Button Pattern

```tsx
// Primary action button with gradient
<button
  className="
  px-6 py-2.5 rounded-button
  bg-gradient-to-r from-violet-600 to-blue-500
  dark:from-violet-400 dark:to-blue-400
  text-white font-medium
  hover:opacity-90 transition-opacity
  disabled:opacity-50 disabled:cursor-not-allowed
"
>
  {label}
</button>
```

---

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: JWT attachment for protected requests

_For any_ HTTP request made by the API Client to a protected endpoint while a JWT token exists in the Auth Store, the request SHALL include an `Authorization: Bearer <token>` header with the exact token value from the store.

**Validates: Requirements 2.3, 16.1**

### Property 2: Automatic logout on 401 response

_For any_ HTTP response with status code 401 received by the API Client from any endpoint, the system SHALL clear the Auth Store (token and user set to null), NOT retry the request, and trigger a redirect to the login page.

**Validates: Requirements 2.4, 16.4**

### Property 3: Route protection without valid token

_For any_ protected route path in the application, if no JWT token exists in the Auth Store or the token has expired, the system SHALL redirect the navigation to the login page without rendering the protected component.

**Validates: Requirements 2.5**

### Property 4: Email and password validation correctness

_For any_ string input, the email validator SHALL accept the input if and only if it contains exactly one `@` symbol with non-empty local and domain parts; the password validator SHALL accept the input if and only if its length is between 8 and 128 characters inclusive.

**Validates: Requirements 2.7**

### Property 5: Error response message isolation

_For any_ API error response containing `{ error: { code, message, details } }`, the frontend SHALL display only the `message` field to the user and SHALL NOT render the `code` or `details` fields in any user-visible UI element.

**Validates: Requirements 2.8**

### Property 6: Workspace slug validation correctness

_For any_ string input, the workspace slug validator SHALL accept the input if and only if it is 3–63 characters long, contains only lowercase alphanumeric characters and hyphens, and does not start or end with a hyphen.

**Validates: Requirements 3.3**

### Property 7: Deploy button reflects memory availability

_For any_ catalog entry with `memory_mb = M` and any current `available_memory_mb = A`, the deploy button for that entry SHALL be disabled if and only if `M > A`.

**Validates: Requirements 4.4**

### Property 8: App card renders all required fields with correct status badge

_For any_ app instance with a valid status (running, stopped, error, deploying, removal-pending), the rendered app card SHALL display the app name, a color-coded status badge matching the status value, the subdomain URL as a clickable link, and memory usage in MB.

**Validates: Requirements 6.1**

### Property 9: Chat message history bounded at 100

_For any_ sequence of messages added to the Agent Chat, the visible message list SHALL never exceed 100 messages. When adding a message that would exceed this limit, the oldest message SHALL be removed first.

**Validates: Requirements 8.1**

### Property 10: Agent prompt validation

_For any_ string submitted as an agent prompt, the system SHALL accept it if and only if it is non-empty (after trimming whitespace) and at most 2000 characters in length.

**Validates: Requirements 8.2**

### Property 11: Catalog entry form validation

_For any_ set of catalog entry form inputs, the validator SHALL accept the input if and only if: app_name is 1–100 characters, description is 1–200 characters, memory_mb is a positive integer, docker_image is 1–255 characters, and image_tag is 1–100 characters.

**Validates: Requirements 11.2, 11.3**

### Property 12: Memory utilization progress bar accuracy

_For any_ pair of values (used_mb, available_mb) where both are non-negative and their sum is greater than zero, the progress bar percentage SHALL equal `Math.round(used_mb / (used_mb + available_mb) * 100)`.

**Validates: Requirements 12.2**

### Property 13: Filter application resets pagination

_For any_ paginated view (audit logs, users, workspaces) currently displaying page N > 1, when any filter criterion changes, the pagination SHALL reset to page 1.

**Validates: Requirements 13.4**

### Property 14: Theme toggle round-trip and persistence

_For any_ initial theme mode (dark or light), toggling the theme twice SHALL return to the original mode. After any toggle, the current mode SHALL be persisted to localStorage such that reading the persisted value returns the current mode.

**Validates: Requirements 14.3**

### Property 15: Toast notification maximum visibility

_For any_ sequence of toast notifications added to the notification queue, at most 3 toasts SHALL be visible simultaneously. When a 4th toast is added, the oldest visible toast SHALL be removed or dismissed.

**Validates: Requirements 15.7**

### Property 16: API Client retry with exponential backoff

_For any_ network error (connection failure or timeout) received by the API Client, the client SHALL retry the request up to 3 times with delays following exponential backoff: delay for attempt N (1-indexed) SHALL be `2^(N-1) * 1000` milliseconds. After 3 failed retries, the error SHALL be surfaced to the calling component.

**Validates: Requirements 16.2, 16.3**

### Property 17: Non-401 client errors are not retried

_For any_ HTTP response with a 4xx status code other than 401 (e.g., 400, 403, 404, 409, 422), the API Client SHALL NOT retry the request and SHALL pass the error response body directly to the calling component.

**Validates: Requirements 16.5**

---

## Error Handling

### Error Flow Architecture

```mermaid
graph TD
    APIResponse[API Response] --> Interceptor[Axios Response Interceptor]

    Interceptor --> |"2xx"| Success[Return parsed data]
    Interceptor --> |"401"| Logout[Clear AuthStore → Redirect /login]
    Interceptor --> |"4xx ≠ 401"| ClientError[Throw typed error to caller]
    Interceptor --> |"Network Error / Timeout"| Retry{Retry count < 3?}

    Retry --> |Yes| Backoff[Wait 2^N seconds] --> RetryReq[Retry request]
    RetryReq --> Interceptor
    Retry --> |No| NetworkError[Throw network error to caller]

    ClientError --> PageHandler[Page Error Handler]
    NetworkError --> PageHandler

    PageHandler --> |"Display"| Toast[Toast Notification]
    PageHandler --> |"Inline"| InlineError[Inline Error Message]
    PageHandler --> |"Full page"| ErrorState[Error State Component]
```

### Error Handling by Layer

| Layer              | Responsibility                                           | Example                                         |
| ------------------ | -------------------------------------------------------- | ----------------------------------------------- |
| **API Client**     | Retry network errors, detect 401, parse error bodies     | Exponential backoff, auto-logout                |
| **Zustand Store**  | Catch API errors, set error state, trigger notifications | `workspaceStore.error = response.error.message` |
| **Page Component** | Display contextual error UI (inline, toast, full-page)   | Show Error_State with retry button              |
| **UI Components**  | Render error visual states                               | Red border on invalid input                     |

### Error UI Patterns

| Error Type                    | UI Treatment                     | Auto-dismiss |
| ----------------------------- | -------------------------------- | ------------ |
| Validation error              | Inline red text below field      | No           |
| 409 Conflict                  | Inline message in form           | No           |
| 422 Resource exhaustion       | Inline message with details      | No           |
| 429 Credit exhausted          | Non-dismissible banner           | No           |
| Network error (after retries) | Toast notification               | 5 seconds    |
| 500 Server error              | Toast notification               | 5 seconds    |
| Data load failure             | Full-page Error_State with retry | No           |
| Deployment failure            | Toast notification               | 5 seconds    |
| Lifecycle action failure      | Toast + restore previous state   | 5 seconds    |

### Form Validation Strategy

- Client-side validation runs on blur (field-level) and on submit (form-level)
- Errors displayed within 300ms of the trigger event
- Inline error messages appear directly below the invalid field
- Fields highlighted with red border ring
- Submit button remains enabled but form submission blocked until validations pass
- Server-side validation errors merged into form error state on API response

---

## Testing Strategy

### Testing Approach

The frontend testing strategy combines property-based tests for universal behaviors (validation, state management, API client logic) with example-based unit tests for specific UI interactions, plus integration tests for full user flows.

### Property-Based Testing

**Library**: fast-check (already in project devDependencies)
**Runner**: Vitest (aligned with Vite toolchain)
**Configuration**: Minimum 100 iterations per property test

Each property test references its design document property:

```typescript
// Tag format:
// Feature: shoalai-frontend-dashboard, Property 1: JWT attachment for protected requests
```

**Properties to implement:**

| Property                     | Module Under Test                | Generator Strategy                            |
| ---------------------------- | -------------------------------- | --------------------------------------------- |
| 1: JWT attachment            | `apiClient` request interceptor  | Random URL paths + token strings              |
| 2: 401 auto-logout           | `apiClient` response interceptor | Random endpoints returning 401                |
| 3: Route protection          | `ProtectedRoute` component       | Random protected route paths                  |
| 4: Email/password validation | `validators.ts` schemas          | Random strings (valid/invalid)                |
| 5: Error message isolation   | Error display utility            | Random `{code, message, details}` objects     |
| 6: Slug validation           | `validators.ts` schema           | Random strings with boundary lengths          |
| 7: Deploy button state       | `CatalogCard` component          | Random `(memory_mb, available)` pairs         |
| 8: App card rendering        | `AppCard` component              | Random app instance objects with all statuses |
| 9: Chat message cap          | `agentStore`                     | Random message sequences (50–150 length)      |
| 10: Prompt validation        | `validators.ts` schema           | Random strings (0–3000 chars, whitespace)     |
| 11: Catalog form validation  | `validators.ts` schema           | Random catalog entry objects                  |
| 12: Progress bar accuracy    | `ProgressBar` component          | Random non-negative number pairs              |
| 13: Filter resets pagination | Paginated components             | Random page numbers + filter changes          |
| 14: Theme toggle round-trip  | `themeStore`                     | Random toggle sequences                       |
| 15: Toast max visibility     | `notificationStore`              | Random toast addition sequences (4+)          |
| 16: Retry backoff            | `apiClient` retry logic          | Random sequences of network errors            |
| 17: 4xx no-retry             | `apiClient` response interceptor | Random 4xx status codes (excl. 401)           |

### Unit Testing (Example-Based)

**Library**: Vitest + @testing-library/react + @testing-library/user-event
**Focus areas**:

- Page rendering with mocked store data
- User interactions (click, type, submit)
- Conditional UI states (loading, empty, error)
- Navigation flows
- Specific error scenarios (409, 422, 429)
- Responsive behavior (sidebar collapse at 768px)
- Accessibility (ARIA attributes, keyboard navigation)

### Integration Testing

**Library**: Vitest + MSW (Mock Service Worker)
**Focus areas**:

- Full authentication flow (register → login → dashboard)
- App deployment flow (catalog → confirm → deploy → workspace update)
- Lifecycle management (stop → restart → view logs)
- Agent chat conversation flow
- Admin CRUD operations

### Test File Structure

```
frontend/tests/
├── property/
│   ├── apiClient.property.test.ts      # Properties 1, 2, 16, 17
│   ├── validators.property.test.ts     # Properties 4, 6, 10, 11
│   ├── components.property.test.ts     # Properties 7, 8, 12
│   ├── agentStore.property.test.ts     # Property 9
│   ├── notificationStore.property.test.ts  # Property 15
│   ├── themeStore.property.test.ts     # Property 14
│   ├── pagination.property.test.ts     # Property 13
│   └── errorDisplay.property.test.ts   # Property 5
├── unit/
│   ├── pages/
│   ├── components/
│   └── stores/
├── integration/
│   ├── auth.integration.test.ts
│   ├── deployment.integration.test.ts
│   └── lifecycle.integration.test.ts
└── setup.ts
```

### Test Configuration

```typescript
// vitest.config.ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    globals: true,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts", "src/main.tsx"],
    },
  },
});
```

### What Is NOT Property-Tested

The following are tested with example-based tests only:

- UI rendering/layout (skeleton cards, responsive breakpoints, glass-morphism effects)
- Specific HTTP status → error message mappings (409, 422, 429 responses)
- Timer-based behavior (30s admin auto-refresh, 5s toast auto-dismiss)
- Navigation flows (route transitions, breadcrumb updates)
- Monorepo file/directory structure (smoke test only)
