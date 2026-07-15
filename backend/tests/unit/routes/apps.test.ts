import request from 'supertest';
import express from 'express';
import appsRoutes from '../../../src/routes/apps';
import { errorHandler } from '../../../src/middleware/errorHandler';
import * as lifecycleService from '../../../src/services/lifecycleService';
import * as workspaceService from '../../../src/services/workspaceService';
import * as deploymentService from '../../../src/services/deploymentService';
import { NotFoundError, ForbiddenError, OrchestratorError, ValidationError } from '../../../src/utils/errors';

// Mock dependencies
jest.mock('../../../src/services/lifecycleService');
jest.mock('../../../src/services/workspaceService');
jest.mock('../../../src/services/deploymentService');
jest.mock('../../../src/middleware/authenticate', () => ({
  authenticate: (req: any, _res: any, next: any) => next(),
}));

const mockStopApp = lifecycleService.stopApp as jest.MockedFunction<typeof lifecycleService.stopApp>;
const mockRestartApp = lifecycleService.restartApp as jest.MockedFunction<typeof lifecycleService.restartApp>;
const mockGetStatus = lifecycleService.getStatus as jest.MockedFunction<typeof lifecycleService.getStatus>;
const mockGetWorkspaceById = workspaceService.getWorkspaceById as jest.MockedFunction<typeof workspaceService.getWorkspaceById>;

function createTestApp(userId?: string) {
  const app = express();
  app.use(express.json());

  // Simulate auth middleware attaching userId
  if (userId) {
    app.use((req, _res, next) => {
      req.userId = userId;
      next();
    });
  }

  app.use('/api/workspaces/:wsId/apps', appsRoutes);
  app.use(errorHandler);
  return app;
}

describe('GET /api/workspaces/:wsId/apps/:appId', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWorkspaceById.mockResolvedValue({
      id: 'ws-123',
      slug: 'my-workspace',
      db_schema_name: 'ws_my_workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });
  });

  it('should return 200 with app status when found', async () => {
    const app = createTestApp('user-123');
    mockGetStatus.mockResolvedValueOnce({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'running',
      memory_usage_mb: 512,
      subdomain_url: 'https://twenty-myws.shoalai.cloud',
    });

    const res = await request(app).get('/api/workspaces/ws-123/apps/inst-456');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'running',
      memory_usage_mb: 512,
      subdomain_url: 'https://twenty-myws.shoalai.cloud',
    });
    expect(mockGetStatus).toHaveBeenCalledWith('ws-123', 'inst-456');
  });

  it('should return 404 when app instance not found', async () => {
    const app = createTestApp('user-123');
    mockGetStatus.mockRejectedValueOnce(new NotFoundError('App instance not found'));

    const res = await request(app).get('/api/workspaces/ws-123/apps/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('should return 403 when user does not own workspace', async () => {
    const app = createTestApp('user-456');
    mockGetWorkspaceById.mockRejectedValueOnce(new ForbiddenError('Access denied'));

    const res = await request(app).get('/api/workspaces/ws-123/apps/inst-456');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('should return 502 on orchestrator error', async () => {
    const app = createTestApp('user-123');
    mockGetStatus.mockRejectedValueOnce(new OrchestratorError('Docker unreachable'));

    const res = await request(app).get('/api/workspaces/ws-123/apps/inst-456');

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('ORCHESTRATOR_ERROR');
  });

  it('should return 400 if no userId (unauthenticated)', async () => {
    const app = createTestApp(); // no userId

    const res = await request(app).get('/api/workspaces/ws-123/apps/inst-456');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/workspaces/:wsId/apps/:appId/stop', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWorkspaceById.mockResolvedValue({
      id: 'ws-123',
      slug: 'my-workspace',
      db_schema_name: 'ws_my_workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });
  });

  it('should return 200 with stop result on success', async () => {
    const app = createTestApp('user-123');
    mockStopApp.mockResolvedValueOnce({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'stopped',
      message: 'App instance stopped successfully',
    });

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/stop');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('stopped');
    expect(res.body.message).toBe('App instance stopped successfully');
    expect(mockStopApp).toHaveBeenCalledWith('ws-123', 'inst-456');
  });

  it('should return 200 when app is already stopped', async () => {
    const app = createTestApp('user-123');
    mockStopApp.mockResolvedValueOnce({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'stopped',
      message: 'App instance is already stopped',
    });

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/stop');

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('App instance is already stopped');
  });

  it('should return 404 when app instance not found', async () => {
    const app = createTestApp('user-123');
    mockStopApp.mockRejectedValueOnce(new NotFoundError('App instance not found'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/nonexistent/stop');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('should return 502 on orchestrator failure', async () => {
    const app = createTestApp('user-123');
    mockStopApp.mockRejectedValueOnce(new OrchestratorError('Docker timeout'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/stop');

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('ORCHESTRATOR_ERROR');
  });

  it('should return 403 when user does not own workspace', async () => {
    const app = createTestApp('user-456');
    mockGetWorkspaceById.mockRejectedValueOnce(new ForbiddenError('Access denied'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/stop');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('POST /api/workspaces/:wsId/apps/:appId/restart', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWorkspaceById.mockResolvedValue({
      id: 'ws-123',
      slug: 'my-workspace',
      db_schema_name: 'ws_my_workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });
  });

  it('should return 200 when restarting a running app', async () => {
    const app = createTestApp('user-123');
    mockRestartApp.mockResolvedValueOnce({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'running',
      message: 'App instance restarted successfully',
    });

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/restart');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('running');
    expect(res.body.message).toBe('App instance restarted successfully');
    expect(mockRestartApp).toHaveBeenCalledWith('ws-123', 'inst-456');
  });

  it('should return 200 when restarting a stopped app', async () => {
    const app = createTestApp('user-123');
    mockRestartApp.mockResolvedValueOnce({
      id: 'inst-456',
      app_name: 'twenty',
      status: 'running',
      message: 'App instance restarted from stopped state',
    });

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/restart');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('running');
    expect(res.body.message).toBe('App instance restarted from stopped state');
  });

  it('should return 404 when app instance not found', async () => {
    const app = createTestApp('user-123');
    mockRestartApp.mockRejectedValueOnce(new NotFoundError('App instance not found'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/nonexistent/restart');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('should return 502 on orchestrator failure', async () => {
    const app = createTestApp('user-123');
    mockRestartApp.mockRejectedValueOnce(new OrchestratorError('Docker unreachable'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/restart');

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('ORCHESTRATOR_ERROR');
  });

  it('should return 403 when user does not own workspace', async () => {
    const app = createTestApp('user-456');
    mockGetWorkspaceById.mockRejectedValueOnce(new ForbiddenError('Access denied'));

    const res = await request(app).post('/api/workspaces/ws-123/apps/inst-456/restart');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
