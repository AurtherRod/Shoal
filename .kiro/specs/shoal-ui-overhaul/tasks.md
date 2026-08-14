# Implementation Plan: Shoal UI Overhaul

## Overview

Pixel-perfect frontend UI overhaul of the Shoal AI application. This plan converts the existing React + Vite + Tailwind + Zustand + React Router frontend from basic functional pages into a production-matching redesign. Tasks are ordered by dependency: design tokens and utility functions first, then shared UI components, then layout shell, then pages, then polish and testing.

## Tasks

- [x] 1. Update design tokens, routing constants, and utility functions
  - [x] 1.1 Extend design tokens in `globals.css` and `tailwind.config.ts`
    - Add dark sidebar-specific CSS variables to `:root` (sidebar-bg: #0f0a1e, sidebar-text, sidebar-muted, sidebar-active-bg, sidebar-border)
    - Add badge color tokens (green for LIVE, red for Failed, amber for Configuring, muted gray for SOON)
    - Add card styling tokens (card-border, card-radius, card-padding)
    - Update `tailwind.config.ts` to reference new sidebar tokens under `colors.sidebar.*`
    - Ensure icon sizing utilities (icon-sm: 16px, icon-md: 20px) are available
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7_

  - [x] 1.2 Update route constants in `src/lib/constants.ts`
    - Replace old routes (DASHBOARD, CATALOG, WORKSPACE, AGENT) with new routes: NEW, INSTALLED, LITE_CATALOG, MEDIUM_CATALOG, AI_STUDIO, SHOAL_APPS, INDUSTRY_PACKS, SETTINGS
    - Keep LOGIN, REGISTER, and all ADMIN routes unchanged
    - Update API constants if needed for credits endpoint
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5_

  - [x] 1.3 Create pure utility functions in `src/lib/utils.ts`
    - Implement `deriveBreadcrumbs(path: string): Breadcrumb[]` — returns breadcrumb array from route path
    - Implement `getAvatarInitial(user: { name?: string; email: string }): string` — returns single uppercase initial
    - Implement `formatMemoryGauge(usedMb: number, totalMb: number): string` — returns "X.X GB / Y.X GB RAM Used"
    - Implement `formatTimeRemaining(resetTime: Date, now: Date): string` — returns "Xh Ym" format
    - Implement `filterAppsByName(apps: App[], query: string): App[]` — case-insensitive name filter
    - Implement `groupByCategory(apps: App[]): Record<string, App[]>` — groups apps by category field
    - Implement `computeFilterCounts(apps: AppInstance[]): { all: number; lite: number; medium: number; aiStudio: number }`
    - Implement `isAppInstalled(appName: string, installedSet: Set<string>): boolean`
    - Implement `shouldShowWhatsNew(version: string, dismissedVersions: string[]): boolean`
    - _Requirements: 2.1, 3.2, 6.2, 6.4, 7.6, 7.8, 14.2, 16.1_

  - [x] 1.4 Write property tests for utility functions
    - **Property 1: Breadcrumb derivation from route path**
    - **Property 2: User avatar initial derivation**
    - **Property 3: Memory gauge formatting**
    - **Property 7: Search filter returns correct subset**
    - **Property 8: Category grouping correctness**
    - **Property 9: Installed app detection**
    - **Property 12: Time remaining formatting**
    - **Property 13: What's New modal visibility logic**
    - **Validates: Requirements 2.1, 2.5, 3.2, 6.4, 7.6, 7.8, 14.2, 16.1**

- [ ] 2. Create new Zustand stores
  - [x] 2.1 Create `uiStore` at `src/stores/uiStore.ts`
    - Define `UIState` interface with: sidebarOpen, chatMode, outputFormat, activeSettingsTab, whatsNewDismissedBuild
    - Implement actions: toggleSidebar, closeSidebar, setChatMode, setOutputFormat, setActiveSettingsTab, dismissWhatsNew
    - Persist sidebarOpen to localStorage key `shoalai-sidebar-open`
    - Persist whatsNewDismissedBuild to localStorage key `shoalai-whats-new-dismissed`
    - _Requirements: 1.8, 4.4, 4.7, 12.1, 16.3_

  - [x] 2.2 Create `creditStore` at `src/stores/creditStore.ts`
    - Define `CreditState` interface with: balance, dailyUsed, dailyLimit, planTotal, bonusTotal, resetTime, activity, isLoading
    - Implement fetchCredits action using apiClient
    - Implement fetchActivity action for credit ledger
    - Handle loading and error states gracefully (show "—" on failure)
    - _Requirements: 2.4, 14.1, 14.2, 14.3, 14.4_

- [x] 3. Create shared UI components
  - [x] 3.1 Create `Badge` component at `src/components/ui/Badge.tsx`
    - Implement variants: count (purple pill with number), soon (gray muted pill), live (green pill), failed (red pill), configuring (amber pill), access-granted (green pill), built-by-shoal (purple outline pill)
    - When variant is "count" and value is 0, render nothing
    - Style with rounded-full, appropriate background/text color per variant, text-xs
    - _Requirements: 1.4, 1.5, 6.5, 17.3_

  - [x] 3.2 Write property test for Badge count rendering
    - **Property 10: Count badge rendering**
    - **Validates: Requirements 1.4, 20.1**

  - [x] 3.3 Create `PillButton` component at `src/components/ui/PillButton.tsx`
    - Implement active/inactive states: active = purple filled with white text, inactive = gray outline
    - Accept optional count prop to show count next to label
    - Rounded-full with px-4 py-1.5 sizing
    - _Requirements: 6.2, 7.2, 7.4_

  - [x] 3.4 Create `CategoryFilter` component at `src/components/ui/CategoryFilter.tsx`
    - Render horizontally scrollable row of PillButton components
    - Accept categories array, activeCategory, and onChange callback
    - "All" is always the first option
    - Style with overflow-x-auto, gap-2, snap-x for smooth horizontal scroll
    - _Requirements: 7.4, 8.3, 9.4, 10.4, 11.4_

  - [x] 3.5 Create `ModeToggle` component at `src/components/ui/ModeToggle.tsx`
    - Segmented control with "Chat" and "Agent" options
    - Active segment has purple background indicator, inactive is transparent
    - Calls onChange with selected mode
    - Rounded-lg container with p-1 inner padding
    - _Requirements: 4.4, 4.7, 5.4_

  - [x] 3.6 Create `OutputFormatToggle` component at `src/components/ui/OutputFormatToggle.tsx`
    - Horizontal row of pill buttons: Auto, PDF, Doc, Markdown, Deck, Sheet, Website
    - Selected pill has purple filled background, others have gray outline
    - Calls onChange with selected format
    - _Requirements: 4.3_

  - [x] 3.7 Create `AppCard` component at `src/components/ui/AppCard.tsx`
    - Accept AppCardProps (app info, status, progress, error, action callbacks)
    - Render: rounded icon (40px), name (semibold), description (muted), tags as pills, subdomain URL link
    - Status-specific rendering: LIVE → green badge + Open button; Failed → red badge + error section + Retry; Deploying → amber badge + progress bar + disabled button
    - Action icon buttons row: settings gear, external link, trash/delete
    - Card styling: 1px border, rounded-xl, p-5, white bg, hover shadow
    - _Requirements: 6.5, 6.6, 6.7, 6.8, 6.9, 7.7, 7.8_

  - [x] 3.8 Write property test for AppCard status → visual variant mapping
    - **Property 5: App status determines card visual variant**
    - **Validates: Requirements 6.6, 6.7, 6.8**

  - [x] 3.9 Write property test for filter tab counts
    - **Property 6: Filter tab counts match tier distribution**
    - **Validates: Requirements 6.2**

  - [x] 3.10 Create `SuggestionCard` component at `src/components/ui/SuggestionCard.tsx`
    - Clickable card with subtle border, rounded-xl, hover shadow transition
    - Accepts text and onClick callback
    - On click, calls onClick with the suggestion text
    - _Requirements: 4.5, 4.6, 5.3_

  - [x] 3.11 Write property test for suggestion card populating input
    - **Property 4: Suggestion card populates input**
    - **Validates: Requirements 4.6**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Create popover and modal components
  - [x] 5.1 Create `MemoryPoolPopover` at `src/components/popovers/MemoryPoolPopover.tsx`
    - Title: "DEDICATED SERVER STATUS / Your Memory Pool"
    - Visual RAM gauge bar (purple fill on gray track) with formatted text from `formatMemoryGauge`
    - APP SLOTS table: Lite (used/∞), Medium (used/32), AI Studio (used/16)
    - Close on click outside (mousedown event listener)
    - Animate in with fade + slide-down
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [x] 5.2 Create `NotificationPopover` at `src/components/popovers/NotificationPopover.tsx`
    - List of recent notifications when they exist
    - Empty state: "No notifications yet." centered text
    - Close on click outside
    - _Requirements: 2.2, 2.6, 20.1, 20.2, 20.3, 20.4_

  - [x] 5.3 Create `UserMenuPopover` at `src/components/popovers/UserMenuPopover.tsx`
    - Display user name and email at top
    - Links: Settings, Waiting list (with ACCESS GRANTED badge), Referrals
    - "Sign out" action in red text at bottom → calls authStore.logout()
    - Close on click outside
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5_

  - [x] 5.4 Create `WhatsNewModal` at `src/components/dialogs/WhatsNewModal.tsx`
    - Sparkle icon, build number, bullet list of changes
    - "Got it" button that dismisses and persists to localStorage via uiStore.dismissWhatsNew
    - Focus trap and role="dialog" for accessibility
    - Backdrop overlay with click-to-close
    - _Requirements: 16.1, 16.2, 16.3_

- [x] 6. Rewrite layout shell components
  - [x] 6.1 Rewrite `Sidebar` at `src/components/layout/Sidebar.tsx`
    - Dark theme background (#0f0a1e) regardless of app light/dark mode — use inline style or hardcoded dark classes
    - "SHOAL.AI" branding in white at top with logo
    - "New chat" purple button (full width minus padding, rounded, chat/plus icon) → navigates to /new
    - Grouped sections with uppercase gray headers (11px, tracking-wider): PRODUCT, APPS (with OPEN-SOURCE APPS sub-header), AI Studio, BY SHOAL, QUICK OPEN
    - Nav items with icons, count badges (purple pill), SOON badges (gray pill), external link icons (open in new tab)
    - Settings gear icon at bottom-left → navigates to /settings
    - Active link highlighting (lighter bg tint + white text)
    - Mobile: hidden off-screen, slides in as overlay when toggled
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9_

  - [x] 6.2 Write property test for active navigation link highlighting
    - **Property 11: Active navigation link highlighting**
    - **Validates: Requirements 1.9**

  - [x] 6.3 Rewrite `TopBar` at `src/components/layout/TopBar.tsx`
    - Height 64px, flex row with items-center
    - Left: hamburger menu button (mobile only) + breadcrumbs from `deriveBreadcrumbs`
    - Right: notification bell (with unread badge) → opens NotificationPopover, server status icon → opens MemoryPoolPopover, credits display (sparkle icon + balance from creditStore), user avatar/initial → opens UserMenuPopover
    - Only one popover open at a time (activePopover state)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 20.1_

  - [x] 6.4 Update `NavigationShell` at `src/components/layout/NavigationShell.tsx`
    - Use new Sidebar (256px fixed left) + TopBar (64px height top) + content area (scrollable)
    - Pass sidebarOpen state from uiStore and onClose/onMenuToggle handlers
    - Responsive: sidebar fixed on md+, overlay on mobile
    - Render `<Outlet />` in content area wrapped with ErrorBoundary
    - _Requirements: 19.1, 19.2, 19.4_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Create Chat and Agent pages
  - [x] 8.1 Create `ChatPage` at `src/pages/customer/ChatPage.tsx`
    - Title "Shoal Chat" (24px+ bold centered), subtitle "Ask about your apps, plan, or ideas." (muted gray)
    - Input area: min-height 56px, rounded-2xl border, placeholder "Ask Shoal anything...", paperclip icon left, purple send button right
    - OutputFormatToggle below input (Auto selected by default)
    - ModeToggle as segmented control (Chat active)
    - 4 suggestion cards in 2x2 grid with specified texts
    - Clicking suggestion populates input
    - Switching Mode_Toggle to Agent → navigate to agent mode (update uiStore.chatMode, no full reload)
    - Send button submits message and shows conversation thread
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [x] 8.2 Create `AgentPage` at `src/pages/customer/AgentPage.tsx`
    - Title "Shoal Agent", subtitle "Build docs, presentations, apps, and more."
    - Same input/OutputFormatToggle/ModeToggle structure as ChatPage but with Agent selected
    - 4 suggestion cards with agent-specific texts
    - Switching Mode_Toggle to Chat → navigate to chat mode
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x] 8.3 Create unified `/new` route handler that renders ChatPage or AgentPage based on `uiStore.chatMode`
    - Single route `/new` that conditionally renders based on mode
    - Mode toggle switches view without route change
    - _Requirements: 18.1_

- [x] 9. Create Installed Apps page
  - [x] 9.1 Create `InstalledAppsPage` at `src/pages/customer/InstalledAppsPage.tsx`
    - Title "Installed apps" (bold large), subtitle with description (muted gray)
    - Filter tabs row: All (count), Lite (count), Medium (count), AI Studio (count) as PillButtons — active = purple filled
    - "X live" green indicator showing running app count
    - "+ Add apps" purple button (top-right) → navigates to /installed/explore
    - Search input with search icon for filtering by name
    - "Browse more" link
    - Render filtered AppCards in responsive grid
    - Confirmation dialog on delete action
    - Empty state: centered illustration + "Install your first app" CTA → /installed/explore
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10_

- [x] 10. Create catalog pages
  - [x] 10.1 Create `LiteCatalogPage` at `src/pages/customer/LiteCatalogPage.tsx`
    - Title "Lite apps", subtitle text, tab pills (Installable/More with counts)
    - Search input with placeholder "Search Lite weight apps"
    - CategoryFilter pills: All, Sales, Marketing, Analytics, Productivity, Communication, Support, Collaboration, Invoicing, Finance, Files, Monitoring, Automation, Ecomm
    - "Showing X live apps" count text
    - Group apps by category with section headers ("Category (count)")
    - 3-column responsive grid of AppCards (icon, name, description, category tag, size ~250 MB, Deploy button, Details link)
    - Installed apps show "✓ Installed" badge + Open button instead of Deploy
    - Deploy button initiates deployment and shows progress on card
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9_

  - [x] 10.2 Create `MediumCatalogPage` at `src/pages/customer/MediumCatalogPage.tsx`
    - Same structure as LiteCatalogPage
    - Title "Medium apps", different subtitle
    - CategoryFilter pills: All, Sales, Marketing, Analytics, Automation, Support, Productivity, Communication, Finance, Internal tools, Design, Operations, Ecomm
    - App sizes display ~1.5 GB
    - Installed apps show "✓ Installed" badge + Open button
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [x] 10.3 Create `AIStudioPage` at `src/pages/customer/AIStudioPage.tsx`
    - Title "AI Studio", subtitle about AI apps and upcoming launch
    - Tab pills: Live on Shoal (count), Coming soon (count)
    - Search input "Search AI Studio apps..."
    - CategoryFilter: All, AI Agents, Chat, Workflows, Development, Research, Marketing, Sales, Creative
    - AppCards with Development tag, ~2.5 GB size
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x] 10.4 Create `ShoalAppsPage` at `src/pages/customer/ShoalAppsPage.tsx`
    - Title "Shoal apps", long subtitle about first-party business software
    - Feature badges row: "Built by Shoal", "Fair pricing", "Fraction of enterprise cost", "AI connected"
    - Search input "Search Shoal apps..."
    - CategoryFilter: All, Marketing, Sales, Fundraising, Projects, People, Legal, Finance, AI, Utilities
    - Group by category with section headers
    - AppCards: icon, name, description, "Soon >" badge, "Built by Shoal" badge, category tag
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 10.5 Create `IndustryPacksPage` at `src/pages/customer/IndustryPacksPage.tsx`
    - Title "Industry packs", subtitle about curated bundles
    - Feature badges row: "Built by Shoal", "Coming soon", "Fair pricing at launch"
    - Search input "Search packs or apps..."
    - CategoryFilter: All, Founders, Commerce, Services, Care
    - Count indicator "X of Y packs · tap for details"
    - 3-column grid of pack cards: icon, name, "Soon >" badge, description, "Built by Shoal" badge, "X apps" count
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

- [x] 11. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Create Settings page
  - [x] 12.1 Create `SettingsPage` at `src/pages/customer/SettingsPage.tsx`
    - Left sidebar tabs: General (Profile & workspace), Billing & Plans (Plan, packs, invoices), AI Usage (Credits & ledger)
    - Tab switching uses uiStore.activeSettingsTab
    - Renders correct panel content based on active tab
    - _Requirements: 12.1_

  - [x] 12.2 Implement General tab content
    - Profile section: editable Name field, read-only Email with note, editable Workspace name, "Save Changes" purple button
    - Password section: Current password, New password, Confirm new password, "Update password" purple button
    - Early access section: Waiting list card (ACCESS GRANTED badge), Referrals card (share link)
    - Danger zone: red-tinted section with sign-out text and button
    - Form validation: password mismatch inline message, empty fields disable submit, server errors as toast
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

  - [x] 12.3 Implement Billing & Plans tab content
    - Current plan card: "CURRENT PLAN" label, "✓ ACTIVE" badge, plan name, price/month, description, "Switch to Free" button
    - Plan details text: "Dedicated server · 16 GB RAM for apps, 10 credits daily + 22,000 / month."
    - Credit packs section: heading + "Quick buy" link + 3 pack cards (Light 3500, Standard 8500, Pro 22000) with prices and buy actions
    - Billing history table: Date, Description, Amount, Status columns
    - Empty billing state: "No billing activity yet."
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [x] 12.4 Implement AI Usage tab content
    - Credits balance card with large number display
    - Breakdown: Daily credits (X / 10 day), Plan & packs total, Bonuses total, reset timer "Daily credits reset in Xh Ym"
    - "Buy credits" purple button → opens purchase modal
    - Credit activity table: DATE & TIME, TYPE (badge), DETAILS, CREDITS (+/- color)
    - Purchase modal: sparkle icon, title "Buy credits", subtitle, 3 options (Light/Standard/Pro) with "Buy →" link
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5_

- [x] 13. Update routing in `App.tsx`
  - [x] 13.1 Update `App.tsx` with new route structure
    - Remove old routes: /dashboard, /catalog, /workspace, /workspace/apps/:appId, /agent
    - Add new routes: /new (ChatPage/AgentPage), /installed, /installed/explore, /installed/power, /installed/ai-apps, /installed/shoal-apps, /installed/industry-packs, /settings
    - Update root redirect from /login to /new for authenticated users
    - Add catch-all route redirecting to /new for authenticated users
    - Keep /login, /register, and all /admin/\* routes unchanged
    - Lazy-load all new page components
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5_

- [x] 14. Responsive layout and mobile handling
  - [x] 14.1 Implement responsive behaviors across all pages
    - Sidebar: fixed at md+, hidden + hamburger toggle on mobile
    - Catalog grids: 3-column on desktop, single-column below 768px
    - App cards: adjust padding and layout for mobile
    - All interactive elements remain accessible at all viewport widths
    - TopBar: show hamburger menu button on mobile only
    - _Requirements: 19.1, 19.2, 19.3, 19.4_

- [x] 15. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties defined in the design document
- Unit tests validate specific examples and edge cases
- The project uses TypeScript with React 18, Vite 5, Tailwind CSS 3, Zustand 4, and React Router 6
- Existing stores (authStore, workspaceStore, chatStore, notificationStore, themeStore) are preserved and reused
- All new pages use lazy loading with Suspense fallback (existing pattern)
- The dark sidebar uses hardcoded dark colors independent of the app's dark/light mode toggle
- `fast-check ^3.23.2` is already a devDependency for property-based tests

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1", "2.2"] },
    { "id": 2, "tasks": ["1.4", "3.1", "3.3", "3.5", "3.6", "3.10"] },
    { "id": 3, "tasks": ["3.2", "3.4", "3.7", "3.11"] },
    { "id": 4, "tasks": ["3.8", "3.9", "5.1", "5.2", "5.3", "5.4"] },
    { "id": 5, "tasks": ["6.1", "6.3"] },
    { "id": 6, "tasks": ["6.2", "6.4"] },
    { "id": 7, "tasks": ["8.1", "8.2"] },
    { "id": 8, "tasks": ["8.3", "9.1"] },
    { "id": 9, "tasks": ["10.1", "10.2", "10.3", "10.4", "10.5"] },
    { "id": 10, "tasks": ["12.1"] },
    { "id": 11, "tasks": ["12.2", "12.3", "12.4"] },
    { "id": 12, "tasks": ["13.1"] },
    { "id": 13, "tasks": ["14.1"] }
  ]
}
```
