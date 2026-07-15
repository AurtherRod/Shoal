import request from 'supertest';
import express from 'express';
import appsRouter from '../../../src/routes/apps';
import { AppError } from '../../../src/utils/errors';

// Mock authenticate middleware (no longer imported by apps.ts, but we keep the mock
// to avoid import errors if any transitive module uses it)
jest.mock('../../../src/middleware/authenticate', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = 'user-123';
    next();
  },
}));

// Mock workspace service
const mockGetWorkspaceById = jest.fn();
jest.mock('../../../src/services/workspaceService', () => ({
  getWorkspaceById: (...args: unknown[]) => mockGetWorkspaceById(...args),
}));

// Mock uninstall service
const mockUninstallApp = jest.fn();
jest.mock('../../../src/services/uninstallService', () => ({
  uninstallApp: (...args: unknown[]) => mockUninstallApp(...args),
}));

// Mock other services that the router imports
jest.mock('../../../src/services/deploymentService', () => ({
  deployApp: jest.fn(),
}));
jest.mock('../../../src/services/lifecycleService', () => ({
  stopApp: jest.fn(),
  restartApp: jest.fn(),
  getStatus: jest.fn(),
}));
jest.mock('../../../src/services/orchestratorService', () => ({
  getServiceLogs: jest.fn(),
}));
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Set up express app with error handler
const app = express();
app.use(express.json());
// Simulate global auth middleware setting req.userId (auth is now applied globally in app.ts)
app.use((req: any, _res: any, next: any) => {
  req.userId = 'user-123';
  next();
});
app.use('/api/workspaces/:wsId/apps', appsRouter);
app.use((err: any, _req: any, res: any, _next: any) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  } else {
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: err.message } });
  }
});

describe('DELETE /api/workspaces/:wsId/apps/:appId', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWorkspaceById.mockResolvedValue({
      id: 'ws-123',
      user_id: 'user-123',
      slug: 'my-workspace',
    });
  });

  it('should return 200 on successful uninstallation', async () => {
    mockUninstallApp.mockResolvedValueOnce({
      success: true,
      message: 'App twenty uninstalled successfully',
      app_id: 'app-456',
      app_name: 'twenty',
    });

    const res = await request(app)
      .delete('/api/workspaces/ws-123/apps/app-456')
      .expect(200);

    expect(res.body).toEqual({
      success: true,
      message: 'App twenty uninstalled successfully',
      app_id: 'app-456',
      app_name: 'twenty',
    });
    expect(mockGetWorkspaceById).toHaveBeenCalledWith('ws-123', 'user-123');
    expect(mockUninstallApp).toHaveBeenCalledWith('ws-123', 'app-456');
  });

  it('should return 404 when app instance is not found', async () => {
    mockUninstallApp.mockRejectedValueOnce(
      new AppError('NOT_FOUND', 'App instance not found')
    );

    const res = await request(app)
      .delete('/api/workspaces/ws-123/apps/app-456')
      .expect(404);

    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('should return 502 when service removal fails', async () => {
    mockUninstallApp.mockRejectedValueOnce(
      new AppError('ORCHESTRATOR_ERROR', 'Uninstallation failed at step 1 (service removal)', {
        step: 1,
        stepName: 'service_removal',
      })
    );

    const res = await request(app)
      .delete('/api/workspaces/ws-123/apps/app-456')
      .expect(502);

    expect(res.body.error.code).toBe('ORCHESTRATOR_ERROR');
    expect(res.body.error.details.step).toBe(1);
  });

  it('should return 500 when database table cleanup fails', async () => {
    mockUninstallApp.mockRejectedValueOnce(
      new AppError('DATABASE_ERROR', 'Uninstallation failed at step 3 (table cleanup)', {
        step: 3,
        stepName: 'table_cleanup',
      })
    );

    const res = await request(app)
      .delete('/api/workspaces/ws-123/apps/app-456')
      .expect(500);

    expect(res.body.error.code).toBe('DATABASE_ERROR');
    expect(res.body.error.details.step).toBe(3);
  });

  it('should return 404 when workspace does not belong to user', async () => {
    mockGetWorkspaceById.mockRejectedValueOnce(
      new AppError('NOT_FOUND', 'Workspace not found')
    );

    const res = await request(app)
      .delete('/api/workspaces/ws-999/apps/app-456')
      .expect(404);

    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
