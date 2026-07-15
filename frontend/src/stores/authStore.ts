import { create } from 'zustand';
import { apiClient, setAuthStoreAccessor } from '@/lib/apiClient';
import { API } from '@/lib/constants';
import type { AuthResponse } from '@/types/api';

const AUTH_STORAGE_KEY = 'shoalai-auth';

interface AuthState {
  token: string | null;
  user: { id: string; email: string; role?: string } | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

// Load persisted auth state from localStorage
function loadPersistedAuth(): { token: string | null; user: AuthState['user']; isAuthenticated: boolean } {
  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed.token && parsed.user) {
        return { token: parsed.token, user: parsed.user, isAuthenticated: true };
      }
    }
  } catch {
    // Ignore parse errors
  }
  return { token: null, user: null, isAuthenticated: false };
}

function persistAuth(token: string | null, user: AuthState['user']) {
  if (token && user) {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }));
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
}

export const useAuthStore = create<AuthState>((set, get) => {
  // Register with API client for bearer token attachment
  setAuthStoreAccessor(() => ({
    token: get().token,
    logout: get().logout,
  }));

  const initial = loadPersistedAuth();

  return {
    ...initial,
    login: async (email, password) => {
      const response = await apiClient.post<AuthResponse>(API.AUTH.LOGIN, { email, password });
      persistAuth(response.token, response.user);
      set({ token: response.token, user: response.user, isAuthenticated: true });
    },
    register: async (email, password) => {
      const response = await apiClient.post<AuthResponse>(API.AUTH.REGISTER, { email, password });
      persistAuth(response.token, response.user);
      set({ token: response.token, user: response.user, isAuthenticated: true });
    },
    logout: () => {
      persistAuth(null, null);
      set({ token: null, user: null, isAuthenticated: false });
    },
  };
});
