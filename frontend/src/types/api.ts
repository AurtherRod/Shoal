// --- Auth ---
export interface AuthResponse {
  token: string;
  user: { id: string; email: string };
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}

// --- Workspace ---
export interface WorkspaceResponse {
  id: string;
  slug: string;
  db_schema_name: string;
  created_at: string;
}

// --- Catalog ---
export interface CatalogEntry {
  app_name: string;
  description: string;
  long_description: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
  logo_url: string;
  category: string;
  status: 'production' | 'coming-soon' | 'disabled';
  tier: 'lite' | 'medium' | 'ai-studio';
}

export interface CatalogResponse {
  apps: CatalogEntry[];
  available_memory_mb: number;
}

// --- App Instance ---
export interface AppInstance {
  id: string;
  workspace_id: string;
  app_name: string;
  status: 'deploying' | 'running' | 'stopped' | 'error' | 'removal-pending';
  subdomain_url: string;
  memory_limit_mb: number;
  deployed_at: string;
  updated_at: string;
}

export interface DeployResponse {
  id: string;
  app_name: string;
  status: string;
  subdomain_url: string;
  memory_limit_mb: number;
}

export interface AppStatusResponse {
  id: string;
  status: string;
  memoryUsageMb: number;
}

export interface LogResponse {
  app_id: string;
  stdout: string;
  stderr: string;
}

// --- Agent ---
export interface AgentPromptRequest {
  message: string;
}

export interface AgentAction {
  type: 'deploy' | 'start' | 'stop' | 'uninstall' | 'visit' | 'navigate';
  label: string;
  app_name?: string;
  url?: string;
}

export interface AgentResponse {
  response: string;
  sources: string[];
  tokens_used: number;
  actions?: AgentAction[];
}

// --- Health ---
export interface HealthResponse {
  status: string;
  memory: {
    infrastructure_reserved_mb: number;
    total_allocated_to_apps_mb: number;
    available_capacity_mb: number;
    running_instances: number;
  } | null;
}

// --- Chat (Frontend-only model) ---
export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  content: string;
  sources?: string[];
  actions?: AgentAction[];
  timestamp: number;
  error?: boolean;
}

// --- Conversation (server-persisted) ---
export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'agent';
  content: string;
  sources: string[];
  actions: AgentAction[];
  tokens_used: number;
  created_at: string;
}

// --- Toast ---
export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  createdAt: number;
}

// --- Admin ---
export interface AdminUser {
  id: string;
  email: string;
  role: string | null;
  registered_at: string;
  workspace_slug: string | null;
  is_disabled: boolean;
}

export interface AdminUserDetails {
  workspace_slug: string | null;
  apps: { app_name: string; status: string; memory_limit_mb: number }[];
  total_memory_mb: number;
  server: {
    id: string;
    hetzner_server_id: number | null;
    server_name: string;
    ipv4_address: string | null;
    ipv6_address: string | null;
    server_type: string;
    status: string;
    location: string;
    error_output: string | null;
    created_at: string;
  } | null;
}

export interface AuditEvent {
  id: string;
  event_type: string;
  user_email: string;
  workspace_slug: string | null;
  timestamp: string;
  details: Record<string, unknown>;
}
