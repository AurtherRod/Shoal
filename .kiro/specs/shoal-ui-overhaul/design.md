# Design Document: Shoal UI Overhaul

## Overview

This design covers a comprehensive pixel-perfect frontend UI overhaul of the Shoal AI application. The existing React + Vite + Tailwind CSS + Zustand + React Router codebase has basic functional pages (Dashboard, Catalog, Workspace, Agent, Admin) that need to be replaced with a production-matching redesign including a dark-themed sidebar, top bar with system indicators, chat/agent interface with mode switching, catalog pages with category filtering, installed apps management, and settings pages.

The overhaul is purely frontend — no backend API changes are required. The existing Zustand stores (authStore, workspaceStore, chatStore, notificationStore, themeStore) and API client will be reused. The routing structure changes from the current paths (`/dashboard`, `/catalog`, `/workspace`, `/agent`) to the production URL scheme (`/new`, `/installed`, `/installed/explore`, etc.).

### Key Design Decisions

1. **Extend existing design token system** rather than replacing it — the current oklch-based CSS variable approach in `globals.css` and `tailwind.config.ts` is well-structured and just needs new dark sidebar tokens added.
2. **Keep all components custom** — no external UI library (Radix, Headless UI, etc.) to be added. Popovers, modals, and toggles are built from scratch using React state + Tailwind.
3. **Preserve Zustand store architecture** — add new stores for UI state (sidebar visibility, active mode, active settings tab) alongside existing stores.
4. **Lazy-load new pages** — follow the existing pattern in `App.tsx` of `lazy()` + `Suspense`.
5. **Dark sidebar is a fixed dark region** — not the global dark mode toggle. The sidebar uses hardcoded dark-theme colors regardless of the app's light/dark mode setting.

## Architecture

```mermaid
graph TD
    subgraph App Shell
        Router[React Router v6]
        NavShell[NavigationShell]
    end

    subgraph Layout
        Sidebar[Sidebar - Dark Theme]
        TopBar[TopBar - Breadcrumbs + Controls]
        Content[Content Area]
    end

    subgraph Pages
        ChatPage[Chat Page /new]
        AgentPage[Agent Page /new?mode=agent]
        InstalledPage[Installed Apps /installed]
        LiteCatalog[Lite Catalog /installed/explore]
        MediumCatalog[Medium Catalog /installed/power]
        AIStudio[AI Studio /installed/ai-apps]
        ShoalApps[Shoal Apps /installed/shoal-apps]
        IndustryPacks[Industry Packs /installed/industry-packs]
        Settings[Settings /settings]
    end

    subgraph Stores
        AuthStore[authStore]
        WorkspaceStore[workspaceStore]
        UIStore[uiStore - new]
        ChatStore[chatStore]
        CreditStore[creditStore - new]
    end

    subgraph Shared Components
        AppCard[AppCard]
        CategoryFilter[CategoryFilter]
        OutputFormatToggle[OutputFormatToggle]
        ModeToggle[ModeToggle]
        MemoryPopover[MemoryPoolPopover]
        UserMenuPopover[UserMenuPopover]
        NotificationPopover[NotificationPopover]
        WhatsNewModal[WhatsNewModal]
        Badge[Badge]
        PillButton[PillButton]
    end

    Router --> NavShell
    NavShell --> Sidebar
    NavShell --> TopBar
    NavShell --> Content
    Content --> Pages
    Pages --> Shared Components
    Pages --> Stores
```

### Layout Structure

The app shell renders a fixed sidebar (256px) on the left and a vertical stack (TopBar 64px + scrollable content area) filling the remaining viewport width. On mobile (< 768px), the sidebar collapses off-screen and becomes an overlay triggered by a hamburger button in the TopBar.

```
┌──────────────────────────────────────────────────┐
│ Sidebar (256px)  │  TopBar (64px height)          │
│                  │────────────────────────────────│
│  SHOAL.AI        │  Content Area                  │
│  [New chat]      │  (page-specific content)       │
│                  │                                │
│  PRODUCT         │                                │
│  · Chat          │                                │
│  · Installed (3) │                                │
│                  │                                │
│  APPS            │                                │
│  · Shoal apps    │                                │
│  · Lite apps     │                                │
│  · Medium (3)    │                                │
│  · AI Studio     │                                │
│                  │                                │
│  BY SHOAL        │                                │
│  · Industry packs│                                │
│                  │                                │
│  QUICK OPEN      │                                │
│  · OpenCap ↗     │                                │
│  · Postiz ↗      │                                │
│                  │                                │
│  ⚙ Settings      │                                │
└──────────────────────────────────────────────────┘
```

## Components and Interfaces

### New/Modified Components

#### Layout Components

| Component         | File                                    | Description                                                               |
| ----------------- | --------------------------------------- | ------------------------------------------------------------------------- |
| `Sidebar`         | `components/layout/Sidebar.tsx`         | Complete rewrite — dark themed, grouped sections, badges, external links  |
| `TopBar`          | `components/layout/TopBar.tsx`          | New — breadcrumbs, notification bell, server status, credits, user avatar |
| `NavigationShell` | `components/layout/NavigationShell.tsx` | Modified — uses new Sidebar/TopBar instead of old layout                  |

#### Shared UI Components

| Component            | File                                   | Description                                           |
| -------------------- | -------------------------------------- | ----------------------------------------------------- |
| `AppCard`            | `components/ui/AppCard.tsx`            | Reusable card for catalog and installed apps          |
| `CategoryFilter`     | `components/ui/CategoryFilter.tsx`     | Horizontal scrollable pill row for category filtering |
| `OutputFormatToggle` | `components/ui/OutputFormatToggle.tsx` | Row of format pills (Auto, PDF, Doc, etc.)            |
| `ModeToggle`         | `components/ui/ModeToggle.tsx`         | Segmented Chat/Agent toggle control                   |
| `Badge`              | `components/ui/Badge.tsx`              | Configurable badge — count, SOON, LIVE, etc.          |
| `PillButton`         | `components/ui/PillButton.tsx`         | Rounded pill button used for tabs and filters         |
| `SuggestionCard`     | `components/ui/SuggestionCard.tsx`     | Clickable suggestion card for Chat/Agent pages        |

#### Popover/Modal Components

| Component             | File                                          | Description                       |
| --------------------- | --------------------------------------------- | --------------------------------- |
| `MemoryPoolPopover`   | `components/popovers/MemoryPoolPopover.tsx`   | Server RAM usage + app slot table |
| `UserMenuPopover`     | `components/popovers/UserMenuPopover.tsx`     | Profile info, links, sign out     |
| `NotificationPopover` | `components/popovers/NotificationPopover.tsx` | Notification list or empty state  |
| `WhatsNewModal`       | `components/dialogs/WhatsNewModal.tsx`        | Build changelog modal             |

#### Page Components

| Page                | File                                   | Route                       |
| ------------------- | -------------------------------------- | --------------------------- |
| `ChatPage`          | `pages/customer/ChatPage.tsx`          | `/new` (default mode)       |
| `AgentPage`         | `pages/customer/AgentPage.tsx`         | `/new` (agent mode)         |
| `InstalledAppsPage` | `pages/customer/InstalledAppsPage.tsx` | `/installed`                |
| `LiteCatalogPage`   | `pages/customer/LiteCatalogPage.tsx`   | `/installed/explore`        |
| `MediumCatalogPage` | `pages/customer/MediumCatalogPage.tsx` | `/installed/power`          |
| `AIStudioPage`      | `pages/customer/AIStudioPage.tsx`      | `/installed/ai-apps`        |
| `ShoalAppsPage`     | `pages/customer/ShoalAppsPage.tsx`     | `/installed/shoal-apps`     |
| `IndustryPacksPage` | `pages/customer/IndustryPacksPage.tsx` | `/installed/industry-packs` |
| `SettingsPage`      | `pages/customer/SettingsPage.tsx`      | `/settings`                 |

### Component Interfaces

```typescript
// --- Sidebar ---
interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SidebarNavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?:
    | { type: "count"; value: number }
    | { type: "soon" }
    | { type: "external" };
}

interface SidebarSection {
  title: string;
  items: SidebarNavItem[];
}

// --- TopBar ---
interface TopBarProps {
  onMenuToggle: () => void;
}

interface Breadcrumb {
  label: string;
  path?: string;
}

// --- AppCard ---
interface AppCardProps {
  app: {
    name: string;
    icon: string;
    description: string;
    category: string;
    size?: string;
    tier: "lite" | "medium" | "ai-studio";
    tags?: string[];
    subdomainUrl?: string;
  };
  status?:
    | "running"
    | "failed"
    | "deploying"
    | "available"
    | "installed"
    | "coming-soon";
  progress?: number;
  errorMessage?: string;
  onDeploy?: () => void;
  onOpen?: () => void;
  onRetry?: () => void;
  onDelete?: () => void;
  onSettings?: () => void;
}

// --- CategoryFilter ---
interface CategoryFilterProps {
  categories: string[];
  activeCategory: string;
  onChange: (category: string) => void;
}

// --- OutputFormatToggle ---
type OutputFormat =
  | "Auto"
  | "PDF"
  | "Doc"
  | "Markdown"
  | "Deck"
  | "Sheet"
  | "Website";

interface OutputFormatToggleProps {
  selected: OutputFormat;
  onChange: (format: OutputFormat) => void;
}

// --- ModeToggle ---
type ChatMode = "chat" | "agent";

interface ModeToggleProps {
  mode: ChatMode;
  onChange: (mode: ChatMode) => void;
}

// --- Badge ---
interface BadgeProps {
  variant:
    | "count"
    | "soon"
    | "live"
    | "failed"
    | "configuring"
    | "access-granted"
    | "built-by-shoal";
  value?: string | number;
}

// --- PillButton ---
interface PillButtonProps {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
}

// --- MemoryPoolPopover ---
interface MemoryPoolPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  ramUsedGb: number;
  ramTotalGb: number;
  slots: {
    lite: { used: number; max: "∞" };
    medium: { used: number; max: number };
    aiStudio: { used: number; max: number };
  };
}

// --- Settings Page ---
type SettingsTab = "general" | "billing" | "ai-usage";

interface SettingsPageState {
  activeTab: SettingsTab;
}

// --- WhatsNewModal ---
interface WhatsNewModalProps {
  isOpen: boolean;
  onDismiss: () => void;
  buildNumber: string;
  changes: string[];
}
```

### Routing Configuration

```typescript
// Updated ROUTES constant
export const ROUTES = {
  LOGIN: "/login",
  REGISTER: "/register",
  NEW: "/new",
  INSTALLED: "/installed",
  LITE_CATALOG: "/installed/explore",
  MEDIUM_CATALOG: "/installed/power",
  AI_STUDIO: "/installed/ai-apps",
  SHOAL_APPS: "/installed/shoal-apps",
  INDUSTRY_PACKS: "/installed/industry-packs",
  SETTINGS: "/settings",
  ADMIN: "/admin",
  ADMIN_USERS: "/admin/users",
  ADMIN_CATALOG: "/admin/catalog",
  ADMIN_RESOURCES: "/admin/resources",
  ADMIN_AUDIT: "/admin/audit",
} as const;
```

## Data Models

### New Zustand Stores

#### `uiStore` — UI state for layout and navigation

```typescript
interface UIState {
  sidebarOpen: boolean;
  chatMode: ChatMode;
  outputFormat: OutputFormat;
  activeSettingsTab: SettingsTab;
  whatsNewDismissedBuild: string | null;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  setChatMode: (mode: ChatMode) => void;
  setOutputFormat: (format: OutputFormat) => void;
  setActiveSettingsTab: (tab: SettingsTab) => void;
  dismissWhatsNew: (buildNumber: string) => void;
}
```

#### `creditStore` — AI credits state

```typescript
interface CreditState {
  balance: number;
  dailyUsed: number;
  dailyLimit: number;
  planTotal: number;
  bonusTotal: number;
  resetTime: string | null;
  activity: CreditActivity[];
  isLoading: boolean;
  fetchCredits: () => Promise<void>;
  fetchActivity: () => Promise<void>;
}

interface CreditActivity {
  id: string;
  date: string;
  type: "daily" | "agent" | "chat";
  details: string;
  amount: number; // positive for credits added, negative for spent
}
```

### Extended API Types

```typescript
// Catalog entry extended with tier and tags
interface CatalogEntryExtended extends CatalogEntry {
  tier: "lite" | "medium" | "ai-studio";
  tags: string[];
  size_label: string;
  is_installed?: boolean;
  status?: "available" | "coming-soon";
}

// Billing/Plans data
interface PlanInfo {
  name: string;
  price: number;
  description: string;
  isActive: boolean;
  features: string[];
}

interface CreditPack {
  id: string;
  name: string;
  credits: number;
  price: number;
}

interface BillingEntry {
  date: string;
  description: string;
  amount: number;
  status: "paid" | "pending" | "failed";
}
```

### LocalStorage Keys

| Key                           | Purpose                                         |
| ----------------------------- | ----------------------------------------------- |
| `shoalai-auth`                | Existing — auth token + user                    |
| `shoalai-theme`               | Existing — dark/light mode                      |
| `shoalai-whats-new-dismissed` | Build number of last dismissed What's New modal |
| `shoalai-sidebar-open`        | Sidebar collapsed state preference (desktop)    |

## Error Handling

### Network Errors

- All API calls continue to use the existing `apiClient` with retry logic and timeout handling.
- Popovers (Memory Pool, Notifications) show a brief inline error message if data fails to load, with a retry link.
- Credit balance in the TopBar shows a `--` placeholder if the fetch fails.

### Navigation Errors

- Undefined routes redirect to `/new` for authenticated users (catch-all route).
- Direct URL access to catalog/settings pages with invalid tab params falls back to the default tab.

### Component Error Boundaries

- The existing `ErrorBoundary` component wraps page-level content.
- Individual popover/modal failures are caught with component-level try/catch and display a dismissible error state.

### Deployment Error Display

- The `AppCard` component renders error messages in a styled red/pink box when `status === 'failed'`.
- Error logs are fetched on demand and displayed inline in the card.

### Form Validation (Settings)

- Password mismatch shows inline validation message below the confirm field.
- Empty required fields disable the submit button with muted styling.
- Server-side errors (e.g., wrong current password) are shown as toast notifications.

## Testing Strategy

### Why Property-Based Testing Does Not Apply

This feature is a **pixel-perfect UI rendering overhaul**. The requirements describe visual layout, styling, navigation routing, and component rendering — not data transformations, parsing, serialization, or algorithmic logic. The acceptance criteria are predominantly:

- Visual layout specifications (fixed widths, colors, spacing)
- Navigation behavior (route matching, redirects)
- Interactive states (popovers open/close, toggles switch)
- Content rendering (correct badges, text, icons appear)

None of these produce meaningful universal quantification properties where testing with 100+ random inputs would find more bugs than targeted examples. The input space is small and well-defined (e.g., a finite set of routes, a finite set of app statuses).

### Testing Approach

**1. Snapshot Tests** — For verifying pixel-perfect rendering of component trees:

- Each shared component (`AppCard`, `Badge`, `CategoryFilter`, `PillButton`, etc.) gets a snapshot test with representative prop combinations.
- Page-level snapshot tests verify correct composition.

**2. Example-Based Unit Tests** — Using Vitest + React Testing Library:

- Sidebar renders correct sections, badges, and active states for each route.
- TopBar breadcrumbs update based on current route.
- Mode toggle switches between Chat and Agent views.
- Output format toggle updates selected state.
- Category filter calls onChange with correct category.
- Settings tab switching renders correct content.
- AppCard renders correct badge/button variants for each status.
- Popovers open on click and close on outside click.
- WhatsNewModal persists dismissed state to localStorage.

**3. Integration Tests** — For routing and navigation flow:

- Root `/` redirects to `/new` for authenticated users.
- Undefined routes redirect to `/new`.
- Sidebar navigation links route to correct pages.
- Login/register routes remain accessible for unauthenticated users.
- Admin routes are guarded by role check.

**4. Visual Regression Tests (manual/CI)** — For verifying pixel-perfect reproduction:

- Capture screenshots of each page at desktop (1440px) and mobile (375px) viewports.
- Compare against production screenshots.

**5. Accessibility Tests** — Using Testing Library's accessibility queries:

- All interactive elements are keyboard accessible.
- Popovers have proper `aria-expanded` and `aria-controls` attributes.
- Modal has focus trap and `role="dialog"`.
- Images/icons have appropriate `aria-label` or `aria-hidden`.

### Test Configuration

- **Framework**: Vitest (already configured in `package.json`)
- **DOM**: jsdom (already in devDependencies)
- **Component Testing**: @testing-library/react + @testing-library/user-event (already installed)
- **Run command**: `npm run test` → `vitest --run`

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Property 1: Breadcrumb derivation from route path

_For any_ valid application route path (e.g., "/installed/explore", "/settings"), the breadcrumb derivation function SHALL return an array where the last element's label matches the page name and the first element is always "Home", with array length corresponding to the route depth + 1.

**Validates: Requirements 2.1**

### Property 2: User avatar initial derivation

_For any_ user object with a non-empty name or email string, the avatar initial function SHALL return the first character of the name (or email if name is absent) uppercased, and the result SHALL always be a single uppercase letter [A-Z].

**Validates: Requirements 2.5**

### Property 3: Memory gauge formatting

_For any_ valid memory usage values (usedMb and totalMb where 0 ≤ usedMb ≤ totalMb and totalMb > 0), the gauge formatting function SHALL produce a string matching the pattern "X.X GB / Y.X GB RAM Used" where X.X = usedMb/1024 rounded to one decimal and Y.X = totalMb/1024 rounded to one decimal.

**Validates: Requirements 3.2**

### Property 4: Suggestion card populates input

_For any_ non-empty suggestion text string, clicking the suggestion card SHALL set the input field's value to exactly that string with no mutation.

**Validates: Requirements 4.6**

### Property 5: App status determines card visual variant

_For any_ AppInstance, the rendered AppCard SHALL display: a "LIVE" green badge and "Open" button when status is "running"; a "Failed" red badge, error message section, and "Retry" button when status is "error"; a "Configuring" amber badge, progress bar, and disabled button when status is "deploying". The mapping is exhaustive over all status values.

**Validates: Requirements 6.6, 6.7, 6.8**

### Property 6: Filter tab counts match tier distribution

_For any_ list of installed AppInstances with tier metadata, the filter tab counts SHALL satisfy: "All" count equals total length, "Lite" count equals apps where tier === 'lite', "Medium" count equals apps where tier === 'medium', and "AI Studio" count equals apps where tier === 'ai-studio', and the sum of tier counts SHALL equal the All count.

**Validates: Requirements 6.2**

### Property 7: Search filter returns correct subset

_For any_ non-empty search query string and any list of apps, the filtered result SHALL only contain apps whose name includes the query string (case-insensitive). Additionally, _for any_ app in the original list whose name includes the query, that app SHALL appear in the filtered result (no false negatives).

**Validates: Requirements 6.4**

### Property 8: Category grouping correctness

_For any_ list of catalog apps with category fields, the groupBy category function SHALL produce groups where: every app in a group has a category field matching the group key, the sum of all group sizes equals the original list length, and each group's header count matches the number of items in that group.

**Validates: Requirements 7.6, 10.5**

### Property 9: Installed app detection

_For any_ catalog entry and any set of installed app names, the isInstalled flag SHALL be true if and only if the catalog entry's app_name exists in the installed set. This determines whether the Deploy button or the "✓ Installed" badge is shown.

**Validates: Requirements 7.8, 8.5**

### Property 10: Count badge rendering

_For any_ non-negative integer count value, the Badge component with variant "count" SHALL render the exact numeric value as text content. When count is 0, no badge element SHALL be rendered.

**Validates: Requirements 1.4, 20.1**

### Property 11: Active navigation link highlighting

_For any_ route path that matches a sidebar navigation item's path (using React Router's matching rules), that navigation item SHALL have the active styling class applied, and all non-matching items SHALL NOT have the active styling class.

**Validates: Requirements 1.9**

### Property 12: Time remaining formatting

_For any_ future timestamp (resetTime > now), the time-remaining formatter SHALL produce a string in "Xh Ym" format where X hours and Y minutes correctly represent the difference between resetTime and the current time, with 0 ≤ Y < 60 and X ≥ 0.

**Validates: Requirements 14.2**

### Property 13: What's New modal visibility logic

_For any_ build version string, the WhatsNewModal SHALL be shown if and only if that version string is NOT present in the localStorage dismissed-versions set. After dismissal, the version SHALL be present in the set and the modal SHALL not appear for that version again.

**Validates: Requirements 16.1, 16.3**

## Error Handling

### Network Errors

| Scenario                            | Behavior                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| API call fails (500, network error) | Show toast via `notificationStore.addToast({ type: 'error', message })`. No page crash. |
| Unauthorized (401)                  | `authStore.logout()` called via apiClient interceptor → redirect to /login              |
| Workspace not found                 | Show empty state with "Create workspace" CTA on /installed                              |
| Deploy fails mid-progress           | AppCard transitions to "failed" status with error message and Retry button              |
| Credit purchase fails               | Modal shows inline error, does not close                                                |
| Settings save fails                 | Form shows inline validation error below the failed field                               |

### UI Error Boundaries

- The existing `ErrorBoundary` component wraps the `<Outlet />` in NavigationShell to catch render errors in any page without crashing the shell.
- Individual popovers catch their own render errors and close gracefully.

### Popover Edge Cases

- Click-outside detection uses `mousedown` event to handle cases where user starts clicking inside popover but releases outside.
- Multiple popovers cannot be open simultaneously — opening one closes any other open popover (managed by a single `activePopover` state in TopBar).

### Loading States

- Skeleton placeholders for AppCards during data fetch (pulsing gray rectangles matching card dimensions).
- Disabled buttons with spinner icon during async operations (deploy, save, password update).
- Credits display shows "—" while loading.

### Empty States

- Installed apps with no apps: centered illustration + "Install your first app" CTA → navigates to /installed/explore.
- Catalog with no results after filter/search: "No apps match your filters" with clear-filters button.
- Notifications popover empty: "No notifications yet." centered text.
- Billing history empty: "No billing activity yet." centered text.

## Testing Strategy

### Overview

The testing approach uses a dual strategy:

1. **Property-based tests** (fast-check) — verify universal correctness properties across generated inputs for pure logic functions
2. **Example-based unit tests** (vitest + @testing-library/react) — verify specific UI interactions, rendering, and integration points

### Property-Based Testing (fast-check)

The project already has `fast-check ^3.23.2` as a dev dependency. Each property test runs a minimum of 100 iterations.

**Tag format:** `Feature: shoal-ui-overhaul, Property {number}: {property_text}`

Properties to implement as PBT:

| Property                  | Function Under Test                          | Generator Strategy                               |
| ------------------------- | -------------------------------------------- | ------------------------------------------------ |
| 1: Breadcrumb derivation  | `deriveBreadcrumbs(path)`                    | Generate valid route paths from route table      |
| 2: Avatar initial         | `getAvatarInitial(user)`                     | Generate user objects with random names/emails   |
| 3: Memory gauge format    | `formatMemoryGauge(usedMb, totalMb)`         | Generate integer pairs where 0 ≤ used ≤ total    |
| 4: Suggestion → input     | `SuggestionCard` click handler               | Generate arbitrary non-empty strings             |
| 5: Status → card variant  | `getCardVariant(status)`                     | Generate from status enum values                 |
| 6: Filter tab counts      | `computeFilterCounts(apps)`                  | Generate arrays of AppInstance with random tiers |
| 7: Search filter          | `filterAppsByName(apps, query)`              | Generate app lists + query substrings            |
| 8: Category grouping      | `groupByCategory(apps)`                      | Generate app lists with random categories        |
| 9: Installed detection    | `isAppInstalled(catalogEntry, installedSet)` | Generate catalog entries + installed name sets   |
| 10: Count badge           | `Badge` component render                     | Generate non-negative integers                   |
| 11: Active nav link       | Sidebar NavLink rendering                    | Generate route paths matching nav items          |
| 12: Time remaining        | `formatTimeRemaining(resetTime, now)`        | Generate future timestamps                       |
| 13: What's New visibility | `shouldShowWhatsNew(version, dismissed)`     | Generate version strings + dismissed sets        |

### Example-Based Unit Tests

Focus on:

- Component rendering snapshots (each page renders without crash)
- Interaction flows (click deploy → progress → complete)
- Navigation (clicking sidebar items navigates correctly)
- Responsive behavior (mobile vs desktop rendering)
- Popover open/close lifecycle
- Form submission with validation
- Error state rendering

### Integration Tests

- Settings profile save (mock API, verify payload)
- Password update flow (validation + API call)
- Deploy flow (mock API, verify optimistic update + polling)
- Notification fetch and display

### Test File Structure

```
frontend/
  tests/
    property/
      breadcrumbs.property.test.ts
      avatarInitial.property.test.ts
      memoryGauge.property.test.ts
      filterCounts.property.test.ts
      searchFilter.property.test.ts
      categoryGrouping.property.test.ts
      installedDetection.property.test.ts
      badge.property.test.ts
      timeRemaining.property.test.ts
      whatsNew.property.test.ts
      statusVariant.property.test.ts
    unit/
      components/
        Sidebar.test.tsx
        TopBar.test.tsx
        AppCard.test.tsx
        ModeToggle.test.tsx
        OutputFormatToggle.test.tsx
        CategoryFilter.test.tsx
        Popover.test.tsx
      pages/
        ChatAgentPage.test.tsx
        InstalledAppsPage.test.tsx
        LiteCatalogPage.test.tsx
        SettingsPage.test.tsx
    integration/
      deploy.integration.test.tsx
      settings.integration.test.tsx
```
