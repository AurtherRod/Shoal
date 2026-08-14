import { http, HttpResponse } from 'msw';

// --- Mock data ---
export const mockUser = { id: 'user-1', email: 'test@example.com' };
export const mockToken = 'mock-jwt-token-abc123';

export const mockWorkspace = {
  id: 'ws-1',
  slug: 'my-workspace',
  db_schema_name: 'ws_my_workspace',
  created_at: '2024-01-01T00:00:00Z',
};

export const mockCatalogApps = [
  {
    app_name: 'Chatwoot',
    description: 'Customer support tool',
    long_description: 'Full-featured customer support platform',
    memory_mb: 256,
    docker_image: 'chatwoot/chatwoot',
    image_tag: 'latest',
    logo_url: '',
    category: 'Support',
  },
  {
    app_name: 'Twenty',
    description: 'CRM platform',
    long_description: 'Open-source CRM platform',
    memory_mb: 512,
    docker_image: 'twentycrm/twenty',
    image_tag: 'v0.10',
    logo_url: '',
    category: 'Sales',
  },
];

export const mockDeployedApps = [
  {
    id: 'app-1',
    workspace_id: 'ws-1',
    app_name: 'Chatwoot',
    status: 'running',
    subdomain_url: 'https://chatwoot.my-workspace.shoalai.cloud',
    memory_limit_mb: 256,
    deployed_at: '2024-01-05T00:00:00Z',
    updated_at: '2024-01-05T00:00:00Z',
  },
  {
    id: 'app-2',
    workspace_id: 'ws-1',
    app_name: 'Twenty',
    status: 'running',
    subdomain_url: 'https://twenty.my-workspace.shoalai.cloud',
    memory_limit_mb: 512,
    deployed_at: '2024-01-06T00:00:00Z',
    updated_at: '2024-01-06T00:00:00Z',
  },
];

export const mockHealth = {
  status: 'healthy',
  memory: {
    infrastructure_reserved_mb: 1024,
    total_allocated_to_apps_mb: 768,
    available_capacity_mb: 1280,
    running_instances: 2,
  },
};

export const mockLogs = {
  app_id: 'app-1',
  stdout: 'Server started on port 3000\nReady to accept connections\n',
  stderr: '',
};

// --- Handlers ---
export const handlers = [
  // Auth
  http.post('/api/auth/register', async () => {
    return HttpResponse.json({ token: mockToken, user: mockUser });
  }),

  http.post('/api/auth/login', async () => {
    return HttpResponse.json({ token: mockToken, user: mockUser });
  }),

  // Catalog
  http.get('/api/catalog', () => {
    return HttpResponse.json({
      apps: mockCatalogApps,
      available_memory_mb: 1280,
    });
  }),

  // Workspaces
  http.get('/api/workspaces', () => {
    return HttpResponse.json(mockWorkspace);
  }),

  // Apps list
  http.get('/api/workspaces/:wsId/apps', () => {
    return HttpResponse.json(mockDeployedApps);
  }),

  // Deploy app
  http.post('/api/workspaces/:wsId/apps', async ({ request }) => {
    const body = (await request.json()) as { app_name: string };
    return HttpResponse.json({
      id: 'app-new',
      app_name: body.app_name,
      status: 'deploying',
      subdomain_url: `https://${body.app_name.toLowerCase()}.my-workspace.shoalai.cloud`,
      memory_limit_mb: 256,
    });
  }),

  // Stop app
  http.post('/api/workspaces/:wsId/apps/:appId/stop', () => {
    return HttpResponse.json({ success: true });
  }),

  // Restart app
  http.post('/api/workspaces/:wsId/apps/:appId/restart', () => {
    return HttpResponse.json({ success: true });
  }),

  // App logs
  http.get('/api/workspaces/:wsId/apps/:appId/logs', () => {
    return HttpResponse.json(mockLogs);
  }),

  // Health
  http.get('/api/health', () => {
    return HttpResponse.json(mockHealth);
  }),

  // Credits
  http.get('/api/workspaces/:wsId/credits', () => {
    return HttpResponse.json({
      balance: 9500,
      daily_used: 3,
      daily_limit: 10,
      plan_total: 22000,
      bonus_total: 500,
      reset_time: null,
    });
  }),

  // Credit activity
  http.get('/api/workspaces/:wsId/credits/activity', () => {
    return HttpResponse.json([]);
  }),
];
