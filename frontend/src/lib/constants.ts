// Route paths (client-side)
export const ROUTES = {
  LOGIN: '/login',
  REGISTER: '/register',
  DASHBOARD: '/dashboard',
  CATALOG: '/catalog',
  WORKSPACE: '/workspace',
  APP_DETAIL: (appId: string) => `/workspace/apps/${appId}`,
  AGENT: '/agent',
  ADMIN: '/admin',
  ADMIN_USERS: '/admin/users',
  ADMIN_CATALOG: '/admin/catalog',
  ADMIN_RESOURCES: '/admin/resources',
  ADMIN_AUDIT: '/admin/audit',
} as const;

// API endpoint paths
export const API = {
  AUTH: {
    LOGIN: '/api/auth/login',
    REGISTER: '/api/auth/register',
  },
  WORKSPACES: '/api/workspaces',
  WORKSPACE: (id: string) => `/api/workspaces/${id}`,
  CATALOG: '/api/catalog',
  APPS: (wsId: string) => `/api/workspaces/${wsId}/apps`,
  APP: (wsId: string, appId: string) => `/api/workspaces/${wsId}/apps/${appId}`,
  APP_STOP: (wsId: string, appId: string) => `/api/workspaces/${wsId}/apps/${appId}/stop`,
  APP_RESTART: (wsId: string, appId: string) => `/api/workspaces/${wsId}/apps/${appId}/restart`,
  APP_LOGS: (wsId: string, appId: string) => `/api/workspaces/${wsId}/apps/${appId}/logs`,
  APP_METRICS: (wsId: string, appId: string) => `/api/workspaces/${wsId}/apps/${appId}/metrics`,
  AGENT_PROMPT: (wsId: string) => `/api/workspaces/${wsId}/agent/prompt`,
  CONVERSATIONS: (wsId: string) => `/api/workspaces/${wsId}/conversations`,
  CONVERSATION_MESSAGES: (wsId: string, convId: string) => `/api/workspaces/${wsId}/conversations/${convId}/messages`,
  CONVERSATION: (wsId: string, convId: string) => `/api/workspaces/${wsId}/conversations/${convId}`,
  HEALTH: '/api/health',
} as const;

// Config values
export const CONFIG = {
  REQUEST_TIMEOUT_MS: 30_000,
  MAX_RETRIES: 3,
  RETRY_BASE_DELAY_MS: 1000,
  TOAST_AUTO_DISMISS_MS: 5000,
  MAX_VISIBLE_TOASTS: 3,
  MAX_CHAT_MESSAGES: 100,
  MAX_PROMPT_LENGTH: 2000,
  ADMIN_PAGE_SIZE: 20,
  AUDIT_PAGE_SIZE: 25,
  SEARCH_MIN_CHARS: 3,
  VALIDATION_DEBOUNCE_MS: 300,
  HEALTH_POLL_INTERVAL_MS: 30_000,
  AGENT_TIMEOUT_MS: 60_000,
  THEME_STORAGE_KEY: 'shoalai-theme',
} as const;
