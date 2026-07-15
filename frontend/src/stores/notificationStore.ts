import { create } from 'zustand';
import { CONFIG } from '@/lib/constants';
import type { Toast } from '@/types/api';

interface NotificationState {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id' | 'createdAt'>) => void;
  removeToast: (id: string) => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  toasts: [],
  addToast: (toast) => {
    const id = crypto.randomUUID();
    const newToast: Toast = { ...toast, id, createdAt: Date.now() };

    set((state) => {
      const updatedToasts = [...state.toasts, newToast];
      // Keep only max visible toasts (remove oldest if exceeded)
      if (updatedToasts.length > CONFIG.MAX_VISIBLE_TOASTS) {
        return { toasts: updatedToasts.slice(-CONFIG.MAX_VISIBLE_TOASTS) };
      }
      return { toasts: updatedToasts };
    });

    // Auto-dismiss after 5s
    setTimeout(() => {
      get().removeToast(id);
    }, CONFIG.TOAST_AUTO_DISMISS_MS);
  },
  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
