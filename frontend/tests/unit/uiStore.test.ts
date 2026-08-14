import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useUIStore } from '@/stores/uiStore';

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
  };
})();

Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock });

describe('uiStore', () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
    // Reset store to defaults
    useUIStore.setState({
      sidebarOpen: true,
      chatMode: 'chat',
      outputFormat: 'Auto',
      activeSettingsTab: 'general',
      whatsNewDismissedBuild: null,
    });
  });

  describe('initial state', () => {
    it('defaults sidebarOpen to true', () => {
      expect(useUIStore.getState().sidebarOpen).toBe(true);
    });

    it('defaults chatMode to chat', () => {
      expect(useUIStore.getState().chatMode).toBe('chat');
    });

    it('defaults outputFormat to Auto', () => {
      expect(useUIStore.getState().outputFormat).toBe('Auto');
    });

    it('defaults activeSettingsTab to general', () => {
      expect(useUIStore.getState().activeSettingsTab).toBe('general');
    });

    it('defaults whatsNewDismissedBuild to null', () => {
      expect(useUIStore.getState().whatsNewDismissedBuild).toBeNull();
    });
  });

  describe('toggleSidebar', () => {
    it('toggles sidebarOpen from true to false', () => {
      useUIStore.getState().toggleSidebar();
      expect(useUIStore.getState().sidebarOpen).toBe(false);
    });

    it('toggles sidebarOpen from false to true', () => {
      useUIStore.setState({ sidebarOpen: false });
      useUIStore.getState().toggleSidebar();
      expect(useUIStore.getState().sidebarOpen).toBe(true);
    });

    it('persists to localStorage', () => {
      useUIStore.getState().toggleSidebar();
      expect(localStorageMock.setItem).toHaveBeenCalledWith('shoalai-sidebar-open', 'false');
    });
  });

  describe('closeSidebar', () => {
    it('sets sidebarOpen to false', () => {
      useUIStore.getState().closeSidebar();
      expect(useUIStore.getState().sidebarOpen).toBe(false);
    });

    it('persists false to localStorage', () => {
      useUIStore.getState().closeSidebar();
      expect(localStorageMock.setItem).toHaveBeenCalledWith('shoalai-sidebar-open', 'false');
    });
  });

  describe('setChatMode', () => {
    it('sets chatMode to agent', () => {
      useUIStore.getState().setChatMode('agent');
      expect(useUIStore.getState().chatMode).toBe('agent');
    });

    it('sets chatMode to chat', () => {
      useUIStore.setState({ chatMode: 'agent' });
      useUIStore.getState().setChatMode('chat');
      expect(useUIStore.getState().chatMode).toBe('chat');
    });
  });

  describe('setOutputFormat', () => {
    it('sets outputFormat to PDF', () => {
      useUIStore.getState().setOutputFormat('PDF');
      expect(useUIStore.getState().outputFormat).toBe('PDF');
    });

    it('sets outputFormat to Markdown', () => {
      useUIStore.getState().setOutputFormat('Markdown');
      expect(useUIStore.getState().outputFormat).toBe('Markdown');
    });
  });

  describe('setActiveSettingsTab', () => {
    it('sets activeSettingsTab to billing', () => {
      useUIStore.getState().setActiveSettingsTab('billing');
      expect(useUIStore.getState().activeSettingsTab).toBe('billing');
    });

    it('sets activeSettingsTab to ai-usage', () => {
      useUIStore.getState().setActiveSettingsTab('ai-usage');
      expect(useUIStore.getState().activeSettingsTab).toBe('ai-usage');
    });
  });

  describe('dismissWhatsNew', () => {
    it('sets whatsNewDismissedBuild to the build number', () => {
      useUIStore.getState().dismissWhatsNew('2.1.0');
      expect(useUIStore.getState().whatsNewDismissedBuild).toBe('2.1.0');
    });

    it('persists to localStorage', () => {
      useUIStore.getState().dismissWhatsNew('3.0.0');
      expect(localStorageMock.setItem).toHaveBeenCalledWith('shoalai-whats-new-dismissed', '3.0.0');
    });
  });
});
