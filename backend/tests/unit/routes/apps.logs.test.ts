import request from 'supertest';
import express from 'express';
import { errorHandler } from '../../../src/middleware/errorHandler';
import * as workspaceService from '../../../src/services/workspaceService';
import * as orchestratorService from '../../../src/services/orchestratorService';
import * as database from '../../../src/config/database';
import { NotFoundError, ForbiddenError, OrchestratorError } from '../../../src/utils/errors';

// Mock dependencies
jest.mock('../../../src/services/workspaceService');
jest.mock('../../../src/services/orchestratorService');
jest.mock('../../../src/config/database');
jest.mock('../../../src/services/deploymentService');
jest.mock('../../../src/services/memoryService');
jest.mock('../../../src/services/lifecycleService');

// Mock authenticate middleware to pass through and set userId
jest.mock('../../../src/middleware/authenticate', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    // userId is set by the test app middleware before this runs
    next();
  },
}));

// Import after mocks are set up
import appsRoutes from '../../../src/routes/apps';

const mockGetWorkspaceById = workspaceService.getWorkspaceById as jest.MockedFunction<
  typeof workspaceService.getWorkspaceById
>;

const mockGetServiceLogs = orchestratorService.getServiceLogs as jest.MockedFunction<
  typeof orchestratorService.getServiceLogs
>;

const mockQuery = database.query as jest.MockedFunction<typeof database.query>;

/**
 * Creates a test Express app with simulated auth middleware.
 */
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

describe('GET /api/workspaces/:wsId/apps/:appId/logs', () => {
  const wsId = 'ws-123';
  const appId = 'app-456';
  const userId = 'user-789';
  const serviceId = 'swarm-svc-001';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 200 with stdout/stderr logs on success', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockResolvedValueOnce({
      id: wsId,
      slug: 'test-ws',
      db_schema_name: 'ws_test_ws',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    mockQuery.mockResolvedValueOnce({
      rows: [{ id: appId, swarm_service_id: serviceId, status: 'running' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    mockGetServiceLogs.mockResolvedValueOnce({
      stdout: 'Server started on port 3000\nReady.',
      stderr: '',
    });

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      app_id: appId,
      stdout: 'Server started on port 3000\nReady.',
      stderr: '',
    });

    expect(mockGetWorkspaceById).toHaveBeenCalledWith(wsId, userId);
    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT id, swarm_service_id, status FROM app_instances WHERE id = $1 AND workspace_id = $2',
      [appId, wsId]
    );
    expect(mockGetServiceLogs).toHaveBeenCalledWith(serviceId, 200, 50 * 1024);
  });

  it('should return 404 when app instance does not exist in workspace', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockResolvedValueOnce({
      id: wsId,
      slug: 'test-ws',
      db_schema_name: 'ws_test_ws',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('App instance not found');
  });

  it('should return 404 when app instance has no swarm_service_id', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockResolvedValueOnce({
      id: wsId,
      slug: 'test-ws',
      db_schema_name: 'ws_test_ws',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    mockQuery.mockResolvedValueOnce({
      rows: [{ id: appId, swarm_service_id: null, status: 'deploying' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('App instance has no associated service');
  });

  it('should return 403 when user does not own the workspace', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockRejectedValueOnce(new ForbiddenError('Access denied'));

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toBe('Access denied');
  });

  it('should return 404 when workspace does not exist', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockRejectedValueOnce(new NotFoundError('Workspace not found'));

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Workspace not found');
  });

  it('should return 502 when orchestrator fails to fetch logs', async () => {
    const app = createTestApp(userId);

    mockGetWorkspaceById.mockResolvedValueOnce({
      id: wsId,
      slug: 'test-ws',
      db_schema_name: 'ws_test_ws',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    mockQuery.mockResolvedValueOnce({
      rows: [{ id: appId, swarm_service_id: serviceId, status: 'running' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    mockGetServiceLogs.mockRejectedValueOnce(new OrchestratorError('Service logs unavailable'));

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('ORCHESTRATOR_ERROR');
  });

  it('should return 400 when no userId (unauthenticated)', async () => {
    const app = createTestApp(); // no userId

    const res = await request(app).get(`/api/workspaces/${wsId}/apps/${appId}/logs`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should prevent cross-workspace data leakage by querying with both appId and wsId', async () => {
    const app = createTestApp(userId);
    const differentWsId = 'ws-other';

    mockGetWorkspaceById.mockResolvedValueOnce({
      id: differentWsId,
      slug: 'other-ws',
      db_schema_name: 'ws_other_ws',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    // App exists but belongs to a different workspace
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    const res = await request(app).get(`/api/workspaces/${differentWsId}/apps/${appId}/logs`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    // Verify the query includes workspace_id filter
    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT id, swarm_service_id, status FROM app_instances WHERE id = $1 AND workspace_id = $2',
      [appId, differentWsId]
    );
  });
});
