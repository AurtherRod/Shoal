# Requirements Document

## Introduction

Pixel-perfect frontend UI overhaul for the Shoal AI application to reproduce the production application exactly as shown in screenshots. The existing React + Vite + Tailwind CSS + Zustand + React Router frontend has basic functional pages but requires a complete visual and structural redesign to match the live production UI identically. Every layout, spacing, color, typography choice, icon, badge, popover, and interaction must replicate the production screenshots. This covers the redesigned sidebar navigation, top bar, chat/agent interface, app catalog pages (Lite, Medium, AI Studio, Shoal Apps, Industry Packs), installed apps management, settings pages (General, Billing, AI Usage), and all supporting popovers, modals, and design system tokens.

## Glossary

- **Sidebar**: The fixed left-hand navigation panel with dark purple/black background containing branding, navigation links grouped by section, and action buttons.
- **Top_Bar**: The horizontal header bar at the top of the content area containing breadcrumbs, notifications, server status, credits display, and user avatar.
- **Chat_Page**: The primary conversational interface at /new where users interact with Shoal AI in Chat mode.
- **Agent_Page**: The agent-mode interface at /new where users request document and app generation from Shoal AI.
- **Installed_Apps_Page**: The page at /installed displaying all apps deployed on the user's dedicated server with status, actions, and filtering.
- **Lite_Catalog**: The catalog page at /installed/explore listing certified lightweight apps available for installation.
- **Medium_Catalog**: The catalog page at /installed/power listing certified medium-tier apps available for installation.
- **AI_Studio_Page**: The catalog page at /installed/ai-apps listing AI studio apps for chat, agents, and generation tools.
- **Shoal_Apps_Page**: The catalog page at /installed/shoal-apps listing first-party business software built by Shoal.
- **Industry_Packs_Page**: The catalog page at /installed/industry-packs listing curated app bundles for specific verticals.
- **Settings_Page**: The settings interface at /settings with tabs for General (profile/workspace), Billing & Plans, and AI Usage.
- **Memory_Pool_Popover**: A popover triggered from the Top_Bar showing dedicated server RAM usage gauge and app slot counts.
- **Credits_Display**: The sparkle icon with number in the Top_Bar showing the user's current AI credit balance.
- **Output_Format_Toggle**: A row of selectable pills (Auto, PDF, Doc, Markdown, Deck, Sheet, Website) that determines the output format for Chat/Agent responses.
- **Mode_Toggle**: A toggle switch allowing users to switch between Chat and Agent modes on the /new page.
- **App_Card**: A reusable card component displaying app icon, name, description, status badge, tags, and action buttons.
- **Category_Filter**: A horizontal row of selectable pill buttons for filtering catalog items by category.
- **What's_New_Modal**: A modal displaying latest build changes with bullet list and dismiss button.
- **User_Menu_Popover**: A dropdown popover from the user avatar showing profile info, navigation links, and sign-out action.
- **Design_Token**: A named CSS custom property or Tailwind configuration value defining colors, spacing, or typography for the design system.

## Requirements

### Requirement 1: Redesigned Sidebar Navigation

**User Story:** As a user, I want a dark-themed sidebar with organized navigation sections, so that I can quickly access all areas of the Shoal platform.

#### Acceptance Criteria

1. THE Sidebar SHALL render with a fixed width of 256px, dark purple/black background (#0f0a1e or equivalent), and "SHOAL.AI" branding text in white at the top with appropriate logo styling.
2. THE Sidebar SHALL display a "New chat" primary button styled with purple background (#7c3aed), white text, rounded corners, full sidebar width minus padding, and a chat/plus icon that navigates the user to the /new route.
3. THE Sidebar SHALL group navigation links into labeled sections with uppercase gray section headers (11px, tracking-wider): PRODUCT (Chat, Installed apps with count badge), APPS (Shoal apps with SOON badge, then under "OPEN-SOURCE APPS" sub-header: Lite apps, Medium apps with installed count badge, Postiz with external link icon), AI Studio, BY SHOAL (Industry packs with SOON badge), and QUICK OPEN (pinned apps like OpenCap, Postiz with external link icons).
4. WHEN a navigation link has a count badge, THE Sidebar SHALL display the current count of installed items in a small purple rounded badge (pill shape) to the right of the link text.
5. WHEN a navigation link has a SOON badge, THE Sidebar SHALL display a "SOON" label in a small muted rounded pill (gray/dark-muted background, small text) to the right of the link text.
6. WHEN a navigation link has an external link icon, THE Sidebar SHALL display a small external-link arrow icon to the right and open the target URL in a new browser tab upon click.
7. THE Sidebar SHALL display a settings gear icon at the bottom-left of the sidebar that navigates to the /settings route.
8. WHILE the viewport width is below the mobile breakpoint (768px), THE Sidebar SHALL be hidden off-screen and togglable via a hamburger menu button in the Top_Bar.
9. WHEN a navigation link is active (current route matches), THE Sidebar SHALL highlight the link with a slightly lighter background tint and white text to indicate the active state.

### Requirement 2: Top Bar Header

**User Story:** As a user, I want a consistent header bar with breadcrumbs and quick-access controls, so that I can orient myself and access notifications, server status, credits, and profile.

#### Acceptance Criteria

1. THE Top_Bar SHALL display breadcrumb navigation showing the current page hierarchy (Home > Page Name).
2. THE Top_Bar SHALL display a notification bell icon on the right side that opens a notifications popover.
3. THE Top_Bar SHALL display a server status icon that opens the Memory_Pool_Popover showing dedicated server RAM usage and app slot counts.
4. THE Top_Bar SHALL display the Credits_Display showing a sparkle icon and the user's current credit balance number.
5. THE Top_Bar SHALL display the user's avatar or initial on the far right that opens the User_Menu_Popover.
6. WHEN the notification bell is clicked and no notifications exist, THE Top_Bar SHALL display a popover with the message "No notifications yet."

### Requirement 3: Memory Pool Popover

**User Story:** As a user, I want to see my server's resource usage at a glance, so that I can understand capacity before installing more apps.

#### Acceptance Criteria

1. WHEN the server status icon in the Top_Bar is clicked, THE Memory_Pool_Popover SHALL appear showing the title "DEDICATED SERVER STATUS / Your Memory Pool."
2. THE Memory_Pool_Popover SHALL display a visual gauge showing current RAM usage in the format "X GB / 16.0 GB RAM Used."
3. THE Memory_Pool_Popover SHALL display an APP SLOTS table with rows for Lite (used/∞), Medium (used/32), and AI Studio (used/16) showing current usage against maximum.
4. WHEN the user clicks outside the Memory_Pool_Popover, THE Memory_Pool_Popover SHALL close.

### Requirement 4: Chat Page Interface

**User Story:** As a user, I want a clean chat interface to ask Shoal AI questions, so that I can get help with my apps, plans, and ideas.

#### Acceptance Criteria

1. THE Chat_Page SHALL display the title "Shoal Chat" in bold large text (24px+) centered on the page with the subtitle "Ask about your apps, plan, or ideas." in muted gray below.
2. THE Chat_Page SHALL display a large rounded text input area (min-height ~56px, rounded-2xl border, subtle gray border) with placeholder text "Ask Shoal anything..." containing a paperclip attachment icon on the left and a circular purple send button (arrow-up icon) on the right.
3. THE Chat_Page SHALL display the Output_Format_Toggle as a horizontal row of pill buttons directly below the input: Auto (highlighted with purple filled background as default), PDF, Doc, Markdown, Deck, Sheet, Website — each as a rounded pill with gray outline when inactive and purple filled when selected.
4. THE Chat_Page SHALL display the Mode_Toggle as a segmented control with "Chat" and "Agent" options, where Chat is selected/active with purple indicator by default.
5. THE Chat_Page SHALL display four suggestion cards in a 2x2 grid below the input area with subtle border, rounded corners, and hover effect: "What apps are installed in my workspace?", "Research Trustopay competitors and summarize findings.", "Help me write a short product update email.", "Create a 5-slide investor pitch deck outline."
6. WHEN a suggestion card is clicked, THE Chat_Page SHALL populate the input area with the suggestion text.
7. WHEN the Mode_Toggle is switched to Agent, THE Chat_Page SHALL transition to the Agent_Page view without a full page reload.
8. WHEN the send button is clicked with non-empty input text, THE Chat_Page SHALL submit the message and display the conversation thread below the input.

### Requirement 5: Agent Page Interface

**User Story:** As a user, I want an agent mode for building documents and apps, so that I can request complex outputs like presentations and landing pages.

#### Acceptance Criteria

1. THE Agent_Page SHALL display the title "Shoal Agent" with the subtitle "Build docs, presentations, apps, and more."
2. THE Agent_Page SHALL display the same input area, Output_Format_Toggle, and Mode_Toggle as the Chat_Page but with Agent selected in the Mode_Toggle.
3. THE Agent_Page SHALL display four suggestion cards: "Build a research brief on open-source CRMs.", "Create a 5-slide investor pitch deck.", "Write a product requirements doc for my idea.", "Scaffold a simple landing page app."
4. WHEN the Mode_Toggle is switched to Chat, THE Agent_Page SHALL navigate the user to the Chat_Page view.

### Requirement 6: Installed Apps Page

**User Story:** As a user, I want to see all my deployed apps with their statuses and actions, so that I can manage my workspace efficiently.

#### Acceptance Criteria

1. THE Installed_Apps_Page SHALL display the title "Installed apps" in bold large text with subtitle "Every Lite, Medium, and AI Studio app on your dedicated server — open, manage, or uninstall." in muted gray.
2. THE Installed_Apps_Page SHALL display filter tabs as pill buttons in a horizontal row: All (count), Lite (count), Medium (count), AI Studio (count) — with the active tab styled as purple filled pill, and a separate "X live" green indicator showing running app count.
3. THE Installed_Apps_Page SHALL display a "+ Add apps" purple button (filled, rounded) in the top-right area that navigates to the Lite_Catalog.
4. THE Installed_Apps_Page SHALL display a search/filter input with search icon for filtering apps by name, and a "Browse more" link nearby.
5. THE Installed_Apps_Page SHALL render each installed app as an App_Card showing: app icon (rounded square, ~40px), app name in semibold, status badge (LIVE green pill, Failed red pill, Configuring yellow pill), description in muted text, tags as small rounded pills (Open source, Lite/Medium, category), and subdomain URL as a clickable link.
6. WHEN an app has status "running", THE App_Card SHALL display a green "LIVE" badge pill and a green "Open" button that opens the app's subdomain URL in a new tab.
7. WHEN an app has status "failed", THE App_Card SHALL display a red "Failed" badge pill, an error log section with red/pink background showing the error message, and a purple "Retry" button.
8. WHEN an app has status "deploying", THE App_Card SHALL display a yellow/amber "Configuring" badge pill, a progress bar (purple fill on gray track) with percentage text, and a disabled gray "Deploying..." button.
9. THE App_Card SHALL display a row of small icon buttons in the card footer or corner: settings gear icon, external link icon (open in new tab), and trash/delete icon with hover states.
10. WHEN the delete icon button is clicked, THE Installed_Apps_Page SHALL prompt for confirmation before uninstalling the app.

### Requirement 7: Lite Apps Catalog

**User Story:** As a user, I want to browse and install lightweight apps from a categorized catalog, so that I can expand my workspace with certified tools.

#### Acceptance Criteria

1. THE Lite_Catalog SHALL display the title "Lite apps" in bold large text with subtitle "Certified apps you can install now. Browse More for upcoming titles." in muted gray.
2. THE Lite_Catalog SHALL display tab pills: Installable (count, purple filled pill active) and More (count, gray outline pill inactive).
3. THE Lite_Catalog SHALL display a search input with placeholder "Search Lite weight apps" and search icon.
4. THE Lite_Catalog SHALL display Category_Filter as a horizontally scrollable row of pill buttons: All (purple filled when active), Sales, Marketing, Analytics, Productivity, Communication, Support, Collaboration, Invoicing, Finance, Files, Monitoring, Automation, Ecomm — each as a rounded pill toggling purple filled on selection.
5. THE Lite_Catalog SHALL display a "Showing X live apps" count indicator text.
6. THE Lite_Catalog SHALL group apps by category with category name and count displayed as section headers (e.g., "Sales (3)").
7. THE Lite_Catalog SHALL render App_Cards in a 3-column responsive grid showing: app icon (rounded, ~36px), name in semibold, one-line description, category tag pill, size text (~250 MB), a purple "Deploy" button, and a "Details" text link.
8. WHEN an app is already installed, THE App_Card SHALL replace the Deploy button with a "✓ Installed" green badge and an "Open" button (green/outline) that opens the app URL.
9. WHEN the Deploy button is clicked, THE Lite_Catalog SHALL initiate the app deployment process and show deployment progress feedback on the card.

### Requirement 8: Medium Apps Catalog

**User Story:** As a user, I want to browse and install medium-tier apps, so that I can deploy more resource-intensive tools to my server.

#### Acceptance Criteria

1. THE Medium_Catalog SHALL display the title "Medium apps" with subtitle "Certified Medium apps you can install now. Browse More for upcoming titles."
2. THE Medium_Catalog SHALL use the same layout structure as the Lite_Catalog including tab pills (Installable, More), search input, Category_Filter pills, category grouping, and 3-column App_Card grid.
3. THE Medium_Catalog SHALL display Category_Filter pills: All, Sales, Marketing, Analytics, Automation, Support, Productivity, Communication, Finance, Internal tools, Design, Operations, Ecomm.
4. THE Medium_Catalog SHALL display app sizes as approximately 1.5 GB on each App_Card.
5. WHEN an app is already installed, THE App_Card SHALL display a "✓ Installed" badge and an "Open" button instead of the Deploy button.

### Requirement 9: AI Studio Page

**User Story:** As a user, I want to browse AI-powered studio apps, so that I can access chat, agent, and generation tools when they launch.

#### Acceptance Criteria

1. THE AI_Studio_Page SHALL display the title "AI Studio" with subtitle "Open-source AI studio apps for chat, agents, and generation tools. Coming soon on Shoal, installs open when AI Studio launches."
2. THE AI_Studio_Page SHALL display tab pills: Live on Shoal (count, purple filled) and Coming soon (count).
3. THE AI_Studio_Page SHALL display a search input with placeholder "Search AI Studio apps..."
4. THE AI_Studio_Page SHALL display Category_Filter pills: All, AI Agents, Chat, Workflows, Development, Research, Marketing, Sales, Creative.
5. THE AI_Studio_Page SHALL render App_Cards showing Development tag and size (~2.5 GB).

### Requirement 10: Shoal Apps Page

**User Story:** As a user, I want to discover first-party Shoal business software, so that I can understand what tools will be available across marketing, sales, and other verticals.

#### Acceptance Criteria

1. THE Shoal_Apps_Page SHALL display the title "Shoal apps" with subtitle "First-party business software built by Shoal across marketing, sales, fundraising, projects, HR, legal, finance, AI, and utilities. Fair pricing, a fraction of the usual stack. Many Coming soon."
2. THE Shoal_Apps_Page SHALL display feature badges: "Built by Shoal", "Fair pricing", "Fraction of enterprise cost", "AI connected."
3. THE Shoal_Apps_Page SHALL display a search input with placeholder "Search Shoal apps..."
4. THE Shoal_Apps_Page SHALL display Category_Filter pills: All, Marketing, Sales, Fundraising, Projects, People, Legal, Finance, AI, Utilities.
5. THE Shoal_Apps_Page SHALL group apps by category with category name and count as section headers.
6. THE Shoal_Apps_Page SHALL render App_Cards showing: icon, name, description, "Soon >" badge, "Built by Shoal" purple badge, and category tag.

### Requirement 11: Industry Packs Page

**User Story:** As a user, I want to browse curated app bundles for my industry, so that I can see what pre-configured stacks will be available.

#### Acceptance Criteria

1. THE Industry_Packs_Page SHALL display the title "Industry packs" with subtitle "Curated Shoal apps for how you work. Tap a pack for the full lineup — fair pricing when they launch."
2. THE Industry_Packs_Page SHALL display feature badges: "Built by Shoal", "Coming soon", "Fair pricing at launch."
3. THE Industry_Packs_Page SHALL display a search input with placeholder "Search packs or apps..."
4. THE Industry_Packs_Page SHALL display Category_Filter pills: All, Founders, Commerce, Services, Care.
5. THE Industry_Packs_Page SHALL display a count indicator in the format "X of Y packs · tap for details."
6. THE Industry_Packs_Page SHALL render pack cards in a 3-column grid showing: icon, name, "Soon >" badge, description, "Built by Shoal" badge, and "X apps" count.

### Requirement 12: Settings Page - General Tab

**User Story:** As a user, I want to manage my profile, workspace name, and password in one place, so that I can keep my account information current.

#### Acceptance Criteria

1. THE Settings_Page SHALL display a left navigation with tabs: General (Profile & workspace), Billing & Plans (Plan, packs, invoices), AI Usage (Credits & ledger).
2. WHEN the General tab is selected, THE Settings_Page SHALL display a Profile section with: editable Name field, read-only Email field with "Contact support to change email." note, editable Workspace name field, and a "Save Changes" purple button.
3. WHEN the General tab is selected, THE Settings_Page SHALL display a Password section with: Current password, New password, Confirm new password fields, and an "Update password" purple button.
4. WHEN the General tab is selected, THE Settings_Page SHALL display an Early access section with two cards: Waiting list (showing ACCESS GRANTED badge) and Referrals (share link and invites).
5. WHEN the General tab is selected, THE Settings_Page SHALL display a Danger zone section with red-tinted styling containing text "Sign out of this browser session. Your workspace and credits stay intact." and a Sign out button.
6. WHEN the Save Changes button is clicked with valid field values, THE Settings_Page SHALL persist the updated profile and workspace name.
7. WHEN the Update password button is clicked with matching new and confirm password values, THE Settings_Page SHALL update the user's password.

### Requirement 13: Settings Page - Billing & Plans Tab

**User Story:** As a user, I want to view my current plan, purchase credit packs, and review billing history, so that I can manage my subscription and credits.

#### Acceptance Criteria

1. WHEN the Billing & Plans tab is selected, THE Settings_Page SHALL display a Current plan card showing: "CURRENT PLAN" label with "✓ ACTIVE" badge, plan name, price per month, description, and a "Switch to Free" button.
2. WHEN the Billing & Plans tab is selected, THE Settings_Page SHALL display plan details: "Dedicated server · 16 GB RAM for apps, 10 credits daily + 22,000 / month."
3. WHEN the Billing & Plans tab is selected, THE Settings_Page SHALL display a Credit packs section with heading "One-time packs add to your chat and agent wallet." and a "Quick buy" link.
4. WHEN the Billing & Plans tab is selected, THE Settings_Page SHALL display three pack cards: Light (3,500 credits), Standard (8,500 credits), Pro (22,000 credits) each showing price and a buy action.
5. WHEN the Billing & Plans tab is selected, THE Settings_Page SHALL display a Billing history table with columns: Date, Description, Amount, Status.

### Requirement 14: Settings Page - AI Usage Tab

**User Story:** As a user, I want to monitor my AI credit balance and usage history, so that I can understand my consumption and top up when needed.

#### Acceptance Criteria

1. WHEN the AI Usage tab is selected, THE Settings_Page SHALL display a Credits balance card showing the total balance as a large number.
2. WHEN the AI Usage tab is selected, THE Settings_Page SHALL display breakdowns: Daily credits (X / 10 day), Plan & packs total, Bonuses total, and a reset timer "Daily credits reset in Xh Ym."
3. WHEN the AI Usage tab is selected, THE Settings_Page SHALL display a "Buy credits" purple button.
4. WHEN the AI Usage tab is selected, THE Settings_Page SHALL display a Credit activity table with columns: DATE & TIME, TYPE (badge: Daily, Agent, Chat), DETAILS, CREDITS (+/- with color coding).
5. WHEN the "Buy credits" button is clicked, THE Settings_Page SHALL open a modal with sparkle icon, title "Buy credits", subtitle "Top up your wallet for chat and agent work.", and three purchase options (Light, Standard, Pro) each with a "Buy →" link.

### Requirement 15: User Menu Popover

**User Story:** As a user, I want a quick-access profile menu from my avatar, so that I can navigate to settings or sign out without going to a separate page.

#### Acceptance Criteria

1. WHEN the user avatar in the Top_Bar is clicked, THE User_Menu_Popover SHALL appear showing the user's name and email.
2. THE User_Menu_Popover SHALL display links to: Settings, Waiting list (with ACCESS GRANTED badge), and Referrals.
3. THE User_Menu_Popover SHALL display a "Sign out" action in red text at the bottom.
4. WHEN the Sign out action is clicked, THE User_Menu_Popover SHALL log the user out and redirect to the login page.
5. WHEN the user clicks outside the User_Menu_Popover, THE User_Menu_Popover SHALL close.

### Requirement 16: What's New Modal

**User Story:** As a user, I want to see what changed in the latest release, so that I can understand new features and fixes.

#### Acceptance Criteria

1. WHEN a new build version is detected that the user has not previously dismissed, THE What's_New_Modal SHALL appear showing a sparkle icon, the build number, and a bullet list of changes.
2. THE What's_New_Modal SHALL display a "Got it" button that dismisses the modal.
3. WHEN the "Got it" button is clicked, THE What's_New_Modal SHALL close and persist the dismissed state so the modal does not appear again for the same build version.

### Requirement 17: Design System Tokens and Theme

**User Story:** As a developer, I want a pixel-perfect design token system, so that the UI identically reproduces the production screenshots across all components.

#### Acceptance Criteria

1. THE Design_Token system SHALL define a color palette matching production exactly: sidebar background (#0f0a1e or equivalent near-black/dark purple), content area background (#ffffff for main, #f9fafb for secondary), purple accent (#7c3aed or equivalent) for primary actions, buttons, active badges, and focus states.
2. THE Design_Token system SHALL define status colors matching production: green (#22c55e) for LIVE/success states, red (#ef4444) for Failed/error states, yellow/amber (#f59e0b) for Configuring/in-progress states.
3. THE Design_Token system SHALL define badge styles matching production: purple filled with white text for active counts, gray outline for inactive states, green filled for ACCESS GRANTED, muted gray text with subtle background for SOON labels.
4. THE Design_Token system SHALL define card styles matching production: 1px solid border (#e5e7eb), border-radius of 12px, padding of 20px-24px, white background, and subtle hover shadow.
5. THE Design_Token system SHALL define typography matching production: Inter or equivalent clean sans-serif font family, page title at 24px/bold, section headers at 16px/semibold, body text at 14px/regular, small text and labels at 12px/medium.
6. THE Design_Token system SHALL define icon styling matching production: outline stroke style, 20px size for navigation icons, 16px for inline and action icons, 1.5px stroke width, currentColor for fill inheritance.
7. THE Design_Token system SHALL define spacing matching production: sidebar width of 256px, top bar height of 64px, page content padding of 32px horizontal and 24px vertical, card gap of 16px-24px between grid items.

### Requirement 18: Routing and Navigation Structure

**User Story:** As a developer, I want a clear routing structure that maps to the production URL scheme, so that all pages are accessible at correct paths.

#### Acceptance Criteria

1. THE Application SHALL define routes: /new (Chat/Agent based on Mode_Toggle), /installed (Installed apps), /installed/explore (Lite catalog), /installed/power (Medium catalog), /installed/ai-apps (AI Studio), /installed/shoal-apps (Shoal Apps), /installed/industry-packs (Industry Packs), /settings (Settings page).
2. THE Application SHALL redirect the root path (/) to /new for authenticated users.
3. THE Application SHALL preserve the existing /login and /register routes for unauthenticated users.
4. THE Application SHALL preserve the existing admin routes (/admin, /admin/users, /admin/catalog, /admin/resources, /admin/audit) accessible only to admin-role users.
5. WHEN an authenticated user navigates to an undefined route, THE Application SHALL redirect to /new.

### Requirement 19: Responsive Layout

**User Story:** As a user, I want the application to work well on different screen sizes, so that I can use Shoal on both desktop and mobile devices.

#### Acceptance Criteria

1. WHILE the viewport width is at or above 768px, THE Application SHALL display the Sidebar as a fixed panel and the content area filling the remaining width.
2. WHILE the viewport width is below 768px, THE Application SHALL hide the Sidebar and display a hamburger menu button in the Top_Bar to toggle Sidebar visibility.
3. WHILE the viewport width is below 768px, THE Application SHALL render catalog App_Cards in a single-column layout instead of 3-column grid.
4. THE Application SHALL ensure all interactive elements (buttons, inputs, toggles) remain accessible at all supported viewport widths.

### Requirement 20: Notification Bell and Popover

**User Story:** As a user, I want a notification system in the header, so that I can stay informed about app deployment events and system updates.

#### Acceptance Criteria

1. THE Top_Bar SHALL display a bell icon with a badge count when unread notifications exist.
2. WHEN the bell icon is clicked, THE Top_Bar SHALL display a notifications popover listing recent notifications.
3. WHEN no notifications exist, THE notifications popover SHALL display the message "No notifications yet."
4. WHEN the user clicks outside the notifications popover, THE notifications popover SHALL close.
