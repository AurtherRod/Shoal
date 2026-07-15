import request from 'supertest';
import express from 'express';
import workspaceRoutes from '../../../src/routes/workspaces';
import { errorHandler } from '../../../src/middleware/errorHandler';
import * as workspaceService from '../../../src/services/workspaceService';
import { ConflictError, ValidationError, NotFoundError, ForbiddenError } from '../../../src/utils/errors';

// Mock the workspaceService
jest.mock('../../../src/services/workspaceService');

const mockCreateWorkspace = workspaceService.createWorkspace as jest.MockedFunction<
  typeof workspaceService.createWorkspace
>;

const mockGetWorkspaceById = workspaceService.getWorkspaceById as jest.MockedFunction<
  typeof workspaceService.getWorkspaceById
>;

// Create a test app that simulates authenticated requests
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

  app.use('/api/workspaces', workspaceRoutes);
  app.use(errorHandler);
  return app;
}

describe('POST /api/workspaces', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 201 with workspace data on successful creation', async () => {
    const app = createTestApp('user-123');
    mockCreateWorkspace.mockResolvedValueOnce({
      id: 'ws-id-1',
      slug: 'my-workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    const res = await request(app)
      .post('/api/workspaces')
      .send({ slug: 'my-workspace' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: 'ws-id-1',
      slug: 'my-workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });
    expect(mockCreateWorkspace).toHaveBeenCalledWith('user-123', 'my-workspace');
  });

  it('should return 400 if slug is missing', async () => {
    const app = createTestApp('user-123');

    const res = await request(app)
      .post('/api/workspaces')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 if no userId on request (unauthenticated)', async () => {
    const app = createTestApp(); // no userId

    const res = await request(app)
      .post('/api/workspaces')
      .send({ slug: 'my-workspace' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 409 when user already has a workspace', async () => {
    const app = createTestApp('user-123');
    mockCreateWorkspace.mockRejectedValueOnce(
      new ConflictError('User already has a workspace', { field: 'user_id' })
    );

    const res = await request(app)
      .post('/api/workspaces')
      .send({ slug: 'new-workspace' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.message).toBe('User already has a workspace');
  });

  it('should return 409 when slug is already taken', async () => {
    const app = createTestApp('user-123');
    mockCreateWorkspace.mockRejectedValueOnce(
      new ConflictError('Workspace slug already taken', { field: 'slug' })
    );

    const res = await request(app)
      .post('/api/workspaces')
      .send({ slug: 'taken-slug' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('should return 400 for invalid slug format', async () => {
    const app = createTestApp('user-123');
    mockCreateWorkspace.mockRejectedValueOnce(
      new ValidationError('Slug must contain only lowercase alphanumeric characters and hyphens', {
        field: 'slug',
      })
    );

    const res = await request(app)
      .post('/api/workspaces')
      .send({ slug: 'INVALID' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/workspaces/:id', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 200 with workspace details when user owns the workspace', async () => {
    const app = createTestApp('user-123');
    mockGetWorkspaceById.mockResolvedValueOnce({
      id: 'ws-id-1',
      slug: 'my-workspace',
      db_schema_name: 'ws_my_workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });

    const res = await request(app).get('/api/workspaces/ws-id-1');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'ws-id-1',
      slug: 'my-workspace',
      db_schema_name: 'ws_my_workspace',
      created_at: '2024-01-01T00:00:00.000Z',
    });
    expect(mockGetWorkspaceById).toHaveBeenCalledWith('ws-id-1', 'user-123');
  });

  it('should return 404 when workspace does not exist', async () => {
    const app = createTestApp('user-123');
    mockGetWorkspaceById.mockRejectedValueOnce(
      new NotFoundError('Workspace not found')
    );

    const res = await request(app).get('/api/workspaces/nonexistent-id');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Workspace not found');
  });

  it('should return 403 when user does not own the workspace', async () => {
    const app = createTestApp('user-456');
    mockGetWorkspaceById.mockRejectedValueOnce(
      new ForbiddenError('Access denied')
    );

    const res = await request(app).get('/api/workspaces/ws-id-1');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toBe('Access denied');
  });

  it('should return 400 if no userId on request (unauthenticated)', async () => {
    const app = createTestApp(); // no userId

    const res = await request(app).get('/api/workspaces/ws-id-1');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
