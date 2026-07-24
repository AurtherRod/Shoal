import { create } from 'zustand';
import { CONFIG } from '@/lib/constants';

interface ThemeState {
  mode: 'dark' | 'light';
  toggle: () => void;
  initialize: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: 'light', // default — matches shoalai.cloud cream theme
  toggle: () => {
    const newMode = get().mode === 'dark' ? 'light' : 'dark';
    set({ mode: newMode });
    localStorage.setItem(CONFIG.THEME_STORAGE_KEY, newMode);
    document.documentElement.classList.toggle('dark', newMode === 'dark');
  },
  initialize: () => {
    const stored = localStorage.getItem(CONFIG.THEME_STORAGE_KEY) as 'dark' | 'light' | null;
    const mode = stored || 'light';
    set({ mode });
    document.documentElement.classList.toggle('dark', mode === 'dark');
  },
}));
