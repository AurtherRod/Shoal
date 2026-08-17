import { create } from 'zustand';

// --- Types ---
export type ChatMode = 'chat' | 'agent';
export type OutputFormat = 'Auto' | 'PDF' | 'Doc' | 'Markdown' | 'Deck' | 'Sheet' | 'Website';
export type SettingsTab = 'general' | 'billing' | 'ai-usage';
export type AdminTab = 'users' | 'catalog' | 'logs';

// --- LocalStorage keys ---
const SIDEBAR_STORAGE_KEY = 'shoalai-sidebar-open';
const WHATS_NEW_STORAGE_KEY = 'shoalai-whats-new-dismissed';

// --- State interface ---
export interface UIState {
  sidebarOpen: boolean;
  chatMode: ChatMode;
  outputFormat: OutputFormat;
  activeSettingsTab: SettingsTab;
  whatsNewDismissedBuild: string | null;
  adminMode: boolean;
  activeAdminTab: AdminTab;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  setChatMode: (mode: ChatMode) => void;
  setOutputFormat: (format: OutputFormat) => void;
  setActiveSettingsTab: (tab: SettingsTab) => void;
  dismissWhatsNew: (buildNumber: string) => void;
  setAdminMode: (on: boolean) => void;
  setActiveAdminTab: (tab: AdminTab) => void;
}

// --- Persistence helpers ---
function loadSidebarOpen(): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored !== null) {
      return stored === 'true';
    }
  } catch {
    // Ignore storage errors (SSR, private browsing, etc.)
  }
  // Default to true (open) on desktop
  return true;
}

function persistSidebarOpen(open: boolean) {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, String(open));
  } catch {
    // Ignore storage errors
  }
}

function loadWhatsNewDismissed(): string | null {
  try {
    return localStorage.getItem(WHATS_NEW_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistWhatsNewDismissed(buildNumber: string) {
  try {
    localStorage.setItem(WHATS_NEW_STORAGE_KEY, buildNumber);
  } catch {
    // Ignore storage errors
  }
}

// --- Store ---
export const useUIStore = create<UIState>((set, get) => ({
  sidebarOpen: loadSidebarOpen(),
  chatMode: 'chat',
  outputFormat: 'Auto',
  activeSettingsTab: 'general',
  whatsNewDismissedBuild: loadWhatsNewDismissed(),
  adminMode: false,
  activeAdminTab: 'users',

  toggleSidebar: () => {
    const next = !get().sidebarOpen;
    persistSidebarOpen(next);
    set({ sidebarOpen: next });
  },

  closeSidebar: () => {
    persistSidebarOpen(false);
    set({ sidebarOpen: false });
  },

  setChatMode: (mode) => {
    set({ chatMode: mode });
  },

  setOutputFormat: (format) => {
    set({ outputFormat: format });
  },

  setActiveSettingsTab: (tab) => {
    set({ activeSettingsTab: tab });
  },

  dismissWhatsNew: (buildNumber) => {
    persistWhatsNewDismissed(buildNumber);
    set({ whatsNewDismissedBuild: buildNumber });
  },

  setAdminMode: (on) => {
    set({ adminMode: on });
  },

  setActiveAdminTab: (tab) => {
    set({ activeAdminTab: tab });
  },
}));
