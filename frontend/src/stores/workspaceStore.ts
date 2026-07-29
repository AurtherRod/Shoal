import { create } from 'zustand';
import { apiClient } from '@/lib/apiClient';
import { API } from '@/lib/constants';
import { useNotificationStore } from './notificationStore';
import type { WorkspaceResponse, AppInstance, DeployResponse, LogResponse, HealthResponse } from '@/types/api';

interface WorkspaceState {
  workspace: WorkspaceResponse | null;
  apps: AppInstance[];
  health: HealthResponse | null;
  isLoading: boolean;
  error: string | null;
  fetchWorkspace: () => Promise<void>;
  createWorkspace: (slug: string) => Promise<void>;
  deployApp: (appName: string) => Promise<void>;
  stopApp: (appId: string) => Promise<void>;
  restartApp: (appId: string) => Promise<void>;
  uninstallApp: (appId: string) => Promise<void>;
  fetchLogs: (appId: string) => Promise<LogResponse>;
  fetchHealth: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  workspace: null,
  apps: [],
  health: null,
  isLoading: false,
  error: null,

  fetchWorkspace: async () => {
    set({ isLoading: true, error: null });
    try {
      const workspace = await apiClient.get<WorkspaceResponse>(API.WORKSPACES);
      const apps = workspace
        ? await apiClient.get<AppInstance[]>(API.APPS(workspace.id))
        : [];
      set({ workspace, apps, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to fetch workspace',
      });
    }
  },

  createWorkspace: async (slug) => {
    set({ isLoading: true, error: null });
    try {
      const workspace = await apiClient.post<WorkspaceResponse>(API.WORKSPACES, { slug });
      set({ workspace, isLoading: false });
    } catch (err) {
      set({ isLoading: false });
      throw err; // Let the component handle specific error codes (409, etc.)
    }
  },

  deployApp: async (appName) => {
    const { workspace } = get();
    if (!workspace) return;
    set({ isLoading: true });
    try {
      const response = await apiClient.post<DeployResponse>(API.APPS(workspace.id), {
        app_name: appName,
      });
      const newApp: AppInstance = {
        id: response.id,
        workspace_id: workspace.id,
        app_name: response.app_name,
        status: response.status as AppInstance['status'],
        subdomain_url: response.subdomain_url,
        memory_limit_mb: response.memory_limit_mb,
        deployed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      set((state) => ({ apps: [...state.apps, newApp], isLoading: false }));
      useNotificationStore.getState().addToast({
        type: 'success',
        message: `${appName} deployed at ${response.subdomain_url}`,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  // Optimistic stop with rollback
  stopApp: async (appId) => {
    const { workspace, apps } = get();
    if (!workspace) return;
    const prevApps = [...apps];
    set((state) => ({
      apps: state.apps.map((a) =>
        a.id === appId ? { ...a, status: 'stopped' as const } : a
      ),
    }));
    try {
      await apiClient.post(API.APP_STOP(workspace.id, appId));
    } catch {
      set({ apps: prevApps });
      useNotificationStore.getState().addToast({
        type: 'error',
        message: 'Failed to stop app',
      });
    }
  },

  // Optimistic restart with rollback
  restartApp: async (appId) => {
    const { workspace, apps } = get();
    if (!workspace) return;
    const prevApps = [...apps];
    set((state) => ({
      apps: state.apps.map((a) =>
        a.id === appId ? { ...a, status: 'running' as const } : a
      ),
    }));
    try {
      await apiClient.post(API.APP_RESTART(workspace.id, appId));
    } catch {
      set({ apps: prevApps });
      useNotificationStore.getState().addToast({
        type: 'error',
        message: 'Failed to restart app',
      });
    }
  },

  // Optimistic uninstall with rollback
  uninstallApp: async (appId) => {
    const { workspace, apps } = get();
    if (!workspace) return;
    const prevApps = [...apps];
    const appName = apps.find((a) => a.id === appId)?.app_name || 'App';
    set((state) => ({ apps: state.apps.filter((a) => a.id !== appId) }));
    try {
      await apiClient.delete(API.APP(workspace.id, appId));
      useNotificationStore.getState().addToast({
        type: 'success',
        message: `${appName} has been removed`,
      });
      // Re-fetch health to update memory display
      get().fetchHealth();
    } catch {
      set({ apps: prevApps });
      useNotificationStore.getState().addToast({
        type: 'error',
        message: 'Failed to uninstall app',
      });
    }
  },

  fetchLogs: async (appId) => {
    const { workspace } = get();
    if (!workspace) throw new Error('No workspace');
    return apiClient.get<LogResponse>(API.APP_LOGS(workspace.id, appId));
  },

  fetchHealth: async () => {
    try {
      const { workspace } = get();
      if (workspace) {
        // Try to fetch stats from the linked Hetzner server
        try {
          const serverStats = await apiClient.get<{ stats: { memory_total_mb: number; memory_used_mb: number; memory_available_mb: number; running_containers: number } | null }>(`/api/workspaces/${workspace.id}/server/stats`);
          if (serverStats.stats) {
            set({
              health: {
                status: 'ok',
                memory: {
                  infrastructure_reserved_mb: 0,
                  total_allocated_to_apps_mb: serverStats.stats.memory_used_mb,
                  available_capacity_mb: serverStats.stats.memory_available_mb,
                  running_instances: serverStats.stats.running_containers,
                },
              },
            });
            return;
          }
          // No server attached — set health to null so dashboard shows "No Server Attached"
          set({ health: null });
          return;
        } catch {
          // Server stats endpoint failed — set health to null
          set({ health: null });
          return;
        }
      }
      set({ health: null });
    } catch {
      // Don't show error for health fetch failures - it's non-critical
    }
  },
}));
