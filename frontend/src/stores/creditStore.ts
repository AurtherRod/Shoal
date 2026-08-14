import { create } from 'zustand';
import { apiClient } from '@/lib/apiClient';
import { API } from '@/lib/constants';
import { useWorkspaceStore } from './workspaceStore';

export interface CreditActivity {
  id: string;
  date: string;
  type: 'daily' | 'agent' | 'chat';
  details: string;
  amount: number; // positive for credits added, negative for spent
}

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

interface CreditsResponse {
  balance: number;
  daily_used: number;
  daily_limit: number;
  plan_total: number;
  bonus_total: number;
  reset_time: string | null;
}

export const useCreditStore = create<CreditState>((set) => ({
  balance: 0,
  dailyUsed: 0,
  dailyLimit: 0,
  planTotal: 0,
  bonusTotal: 0,
  resetTime: null,
  activity: [],
  isLoading: false,

  fetchCredits: async () => {
    const workspace = useWorkspaceStore.getState().workspace;
    if (!workspace) return;

    set({ isLoading: true });
    try {
      const data = await apiClient.get<CreditsResponse>(API.CREDITS(workspace.id));
      set({
        balance: data.balance,
        dailyUsed: data.daily_used,
        dailyLimit: data.daily_limit,
        planTotal: data.plan_total,
        bonusTotal: data.bonus_total,
        resetTime: data.reset_time,
        isLoading: false,
      });
    } catch {
      // On failure, reset balance to 0; UI will show "—" based on error state
      set({
        balance: 0,
        dailyUsed: 0,
        dailyLimit: 0,
        planTotal: 0,
        bonusTotal: 0,
        resetTime: null,
        isLoading: false,
      });
    }
  },

  fetchActivity: async () => {
    const workspace = useWorkspaceStore.getState().workspace;
    if (!workspace) return;

    set({ isLoading: true });
    try {
      const data = await apiClient.get<CreditActivity[]>(API.CREDIT_ACTIVITY(workspace.id));
      set({ activity: data, isLoading: false });
    } catch {
      // On failure, clear activity; UI will show empty state
      set({ activity: [], isLoading: false });
    }
  },
}));
