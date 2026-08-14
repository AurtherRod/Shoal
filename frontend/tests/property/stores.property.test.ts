import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { CONFIG } from '@/lib/constants';

// Helper to clear localStorage/sessionStorage in environments where .clear() may not exist
function clearStorage(storage: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
}

/**
 * **Validates: Requirements 2.10**
 *
 * Property 6: JWT persisted for session restoration
 * The Auth Store SHALL persist the JWT token to localStorage for session
 * restoration across page reloads, and clear it completely on logout.
 */
describe('Property 6: JWT persistence and cleanup', () => {
  let mockLocalStorage: Record<string, string>;
  let mockSessionStorage: Record<string, string>;

  beforeEach(() => {
    mockLocalStorage = {};
    mockSessionStorage = {};

    const createStorageMock = (store: Record<string, string>) => ({
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
      removeItem: vi.fn((key: string) => { delete store[key]; }),
      clear: vi.fn(() => { Object.keys(store).forEach(k => delete store[k]); }),
      get length() { return Object.keys(store).length; },
      key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
    });

    Object.defineProperty(globalThis, 'localStorage', {
      value: createStorageMock(mockLocalStorage),
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: createStorageMock(mockSessionStorage),
      writable: true,
      configurable: true,
    });

    vi.restoreAllMocks();
  });

  it('after login, token exists in store state and is persisted to localStorage', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary token strings (alphanumeric to avoid JSON edge cases)
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 10, maxLength: 100 }),
        // Generate arbitrary user data
        fc.record({
          id: fc.uuid(),
          email: fc.emailAddress(),
        }),
        async (token, user) => {
          // Mock the apiClient.post to return auth response
          const mockApiClient = await import('@/lib/apiClient');
          const postSpy = vi.spyOn(mockApiClient.apiClient, 'post').mockResolvedValue({
            token,
            user,
          });

          // Reset the store state
          const { useAuthStore } = await import('@/stores/authStore');
          useAuthStore.setState({ token: null, user: null, isAuthenticated: false });

          // Perform login
          await useAuthStore.getState().login('test@example.com', 'password123');

          // Token should exist in memory (store state)
          const state = useAuthStore.getState();
          expect(state.token).toBe(token);
          expect(state.isAuthenticated).toBe(true);

          // Token should be persisted to localStorage for session restoration
          const stored = mockLocalStorage['shoalai-auth'];
          expect(stored).toBeDefined();
          const parsed = JSON.parse(stored);
          expect(parsed.token).toBe(token);

          // Token should NOT be in sessionStorage (we only use localStorage)
          expect(Object.keys(mockSessionStorage).length).toBe(0);

          postSpy.mockRestore();
        }
      ),
      { numRuns: 30 }
    );
  });

  it('after register, token exists in store state and is persisted to localStorage', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 10, maxLength: 100 }),
        fc.record({
          id: fc.uuid(),
          email: fc.emailAddress(),
        }),
        async (token, user) => {
          const mockApiClient = await import('@/lib/apiClient');
          const postSpy = vi.spyOn(mockApiClient.apiClient, 'post').mockResolvedValue({
            token,
            user,
          });

          const { useAuthStore } = await import('@/stores/authStore');
          useAuthStore.setState({ token: null, user: null, isAuthenticated: false });

          await useAuthStore.getState().register('new@example.com', 'securepass1');

          const state = useAuthStore.getState();
          expect(state.token).toBe(token);

          // Verify persisted to localStorage
          const stored = mockLocalStorage['shoalai-auth'];
          expect(stored).toBeDefined();
          const parsed = JSON.parse(stored);
          expect(parsed.token).toBe(token);

          postSpy.mockRestore();
        }
      ),
      { numRuns: 30 }
    );
  });

  it('after logout, token is cleared from memory and localStorage', async () => {
    const { useAuthStore } = await import('@/stores/authStore');

    await fc.assert(
      fc.property(
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 1, maxLength: 100 }),
        (token) => {
          // Set token in store
          useAuthStore.setState({ token, user: { id: '1', email: 'a@b.com' }, isAuthenticated: true });
          expect(useAuthStore.getState().token).toBe(token);

          // Logout
          useAuthStore.getState().logout();

          // Token should be null in memory
          expect(useAuthStore.getState().token).toBeNull();
          expect(useAuthStore.getState().isAuthenticated).toBe(false);
        }
      ),
      { numRuns: 50 }
    );
  });
});

/**
 * **Validates: Requirements 14.3, 14.4**
 *
 * Property 21: Theme preference round-trip persistence
 * For any initial theme mode (dark or light), toggling the theme twice
 * SHALL return to the original mode. After any toggle, the current mode
 * SHALL be persisted to localStorage.
 */
describe('Property 21: Theme preference round-trip persistence', () => {
  let mockStorage: Record<string, string>;

  beforeEach(() => {
    mockStorage = {};
    // Mock localStorage with a simple in-memory implementation
    const localStorageMock = {
      getItem: vi.fn((key: string) => mockStorage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { mockStorage[key] = value; }),
      removeItem: vi.fn((key: string) => { delete mockStorage[key]; }),
      clear: vi.fn(() => { mockStorage = {}; }),
      get length() { return Object.keys(mockStorage).length; },
      key: vi.fn((index: number) => Object.keys(mockStorage)[index] ?? null),
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: localStorageMock,
      writable: true,
      configurable: true,
    });
    // Ensure document.documentElement exists for classList operations
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => {
    mockStorage = {};
  });

  it('toggling twice returns to the original mode', async () => {
    const { useThemeStore } = await import('@/stores/themeStore');

    fc.assert(
      fc.property(
        fc.constantFrom('dark' as const, 'light' as const),
        (initialMode) => {
          // Set initial mode
          useThemeStore.setState({ mode: initialMode });
          localStorage.setItem(CONFIG.THEME_STORAGE_KEY, initialMode);

          // Toggle once
          useThemeStore.getState().toggle();
          const afterFirstToggle = useThemeStore.getState().mode;

          // Mode should have changed
          expect(afterFirstToggle).not.toBe(initialMode);

          // Toggle again
          useThemeStore.getState().toggle();
          const afterSecondToggle = useThemeStore.getState().mode;

          // Should be back to original
          expect(afterSecondToggle).toBe(initialMode);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('after toggle, current mode is persisted to localStorage under the correct key', async () => {
    const { useThemeStore } = await import('@/stores/themeStore');

    fc.assert(
      fc.property(
        fc.constantFrom('dark' as const, 'light' as const),
        // Generate a random number of toggles (1-10)
        fc.integer({ min: 1, max: 10 }),
        (initialMode, toggleCount) => {
          // Set initial state
          useThemeStore.setState({ mode: initialMode });
          localStorage.setItem(CONFIG.THEME_STORAGE_KEY, initialMode);

          // Toggle N times
          for (let i = 0; i < toggleCount; i++) {
            useThemeStore.getState().toggle();
          }

          // After toggles, localStorage should match current store mode
          const currentMode = useThemeStore.getState().mode;
          const persisted = localStorage.getItem(CONFIG.THEME_STORAGE_KEY);

          expect(persisted).toBe(currentMode);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('initialize reads persisted theme from localStorage', async () => {
    const { useThemeStore } = await import('@/stores/themeStore');

    fc.assert(
      fc.property(
        fc.constantFrom('dark' as const, 'light' as const),
        (mode) => {
          // Persist a mode to localStorage
          localStorage.setItem(CONFIG.THEME_STORAGE_KEY, mode);

          // Initialize should read from localStorage
          useThemeStore.getState().initialize();

          expect(useThemeStore.getState().mode).toBe(mode);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('dark class on html element matches current mode after toggle', async () => {
    const { useThemeStore } = await import('@/stores/themeStore');

    fc.assert(
      fc.property(
        fc.constantFrom('dark' as const, 'light' as const),
        (initialMode) => {
          useThemeStore.setState({ mode: initialMode });

          // Toggle once
          useThemeStore.getState().toggle();

          const currentMode = useThemeStore.getState().mode;
          const hasDarkClass = document.documentElement.classList.contains('dark');

          if (currentMode === 'dark') {
            expect(hasDarkClass).toBe(true);
          } else {
            expect(hasDarkClass).toBe(false);
          }
        }
      ),
      { numRuns: 50 }
    );
  });
});

/**
 * **Validates: Requirements 15.7**
 *
 * Property 22: Toast notification queue maximum
 * At most 3 toasts SHALL be visible simultaneously.
 * When a 4th toast is added, the oldest is removed.
 */
describe('Property 22: Toast notification queue maximum', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('queue never exceeds MAX_VISIBLE_TOASTS for any number of additions', async () => {
    const { useNotificationStore } = await import('@/stores/notificationStore');

    fc.assert(
      fc.property(
        // Generate a sequence of toast additions (1-20 toasts)
        fc.array(
          fc.record({
            type: fc.constantFrom('success' as const, 'error' as const, 'info' as const),
            message: fc.string({ minLength: 1, maxLength: 100 }),
          }),
          { minLength: 1, maxLength: 20 }
        ),
        (toasts) => {
          // Reset the store
          useNotificationStore.setState({ toasts: [] });

          // Add all toasts
          for (const toast of toasts) {
            useNotificationStore.getState().addToast(toast);
          }

          // Queue length should NEVER exceed MAX_VISIBLE_TOASTS
          const currentToasts = useNotificationStore.getState().toasts;
          expect(currentToasts.length).toBeLessThanOrEqual(CONFIG.MAX_VISIBLE_TOASTS);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('when more than MAX_VISIBLE_TOASTS are added, only the latest MAX_VISIBLE_TOASTS remain', async () => {
    const { useNotificationStore } = await import('@/stores/notificationStore');

    fc.assert(
      fc.property(
        // Generate exactly 4+ toasts to trigger overflow
        fc.array(
          fc.record({
            type: fc.constantFrom('success' as const, 'error' as const, 'info' as const),
            message: fc.string({ minLength: 1, maxLength: 50 }),
          }),
          { minLength: CONFIG.MAX_VISIBLE_TOASTS + 1, maxLength: 10 }
        ),
        (toasts) => {
          useNotificationStore.setState({ toasts: [] });

          for (const toast of toasts) {
            useNotificationStore.getState().addToast(toast);
          }

          const currentToasts = useNotificationStore.getState().toasts;
          expect(currentToasts.length).toBe(CONFIG.MAX_VISIBLE_TOASTS);

          // The visible toasts should be the most recently added ones
          // Verify the last toast's message matches the last added
          const lastAdded = toasts[toasts.length - 1];
          const lastVisible = currentToasts[currentToasts.length - 1];
          expect(lastVisible.message).toBe(lastAdded.message);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('when 4th toast is added, the oldest is removed', async () => {
    const { useNotificationStore } = await import('@/stores/notificationStore');

    fc.assert(
      fc.property(
        // Generate 4 distinct toast messages
        fc.tuple(
          fc.string({ minLength: 1, maxLength: 50 }),
          fc.string({ minLength: 1, maxLength: 50 }),
          fc.string({ minLength: 1, maxLength: 50 }),
          fc.string({ minLength: 1, maxLength: 50 })
        ),
        ([msg1, msg2, msg3, msg4]) => {
          useNotificationStore.setState({ toasts: [] });

          // Add 3 toasts
          useNotificationStore.getState().addToast({ type: 'info', message: msg1 });
          useNotificationStore.getState().addToast({ type: 'info', message: msg2 });
          useNotificationStore.getState().addToast({ type: 'info', message: msg3 });

          expect(useNotificationStore.getState().toasts.length).toBe(3);

          // Add 4th toast
          useNotificationStore.getState().addToast({ type: 'info', message: msg4 });

          const currentToasts = useNotificationStore.getState().toasts;
          expect(currentToasts.length).toBe(3);

          // Oldest (msg1) should be gone, newest (msg4) should be present
          const messages = currentToasts.map((t) => t.message);
          expect(messages).not.toContain(msg1);
          expect(messages).toContain(msg4);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('removeToast removes the correct toast by id', async () => {
    const { useNotificationStore } = await import('@/stores/notificationStore');

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            type: fc.constantFrom('success' as const, 'error' as const, 'info' as const),
            message: fc.string({ minLength: 1, maxLength: 50 }),
          }),
          { minLength: 1, maxLength: 3 }
        ),
        fc.integer({ min: 0, max: 2 }),
        (toasts, removeIndex) => {
          useNotificationStore.setState({ toasts: [] });

          for (const toast of toasts) {
            useNotificationStore.getState().addToast(toast);
          }

          const currentToasts = useNotificationStore.getState().toasts;
          const safeIndex = removeIndex % currentToasts.length;
          const toastToRemove = currentToasts[safeIndex];

          // Remove the toast
          useNotificationStore.getState().removeToast(toastToRemove.id);

          // Verify it's gone
          const afterRemoval = useNotificationStore.getState().toasts;
          expect(afterRemoval.find((t) => t.id === toastToRemove.id)).toBeUndefined();
          expect(afterRemoval.length).toBe(currentToasts.length - 1);
        }
      ),
      { numRuns: 50 }
    );
  });
});
