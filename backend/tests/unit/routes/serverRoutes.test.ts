import request from 'supertest';
import express from 'express';
import { errorHandler } from '../../../src/middleware/errorHandler';
import {
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from '../../../src/utils/errors';

// Mock the database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock the env module — start with a valid HETZNER_API_TOKEN
jest.mock('../../../src/config/env', () => ({
  env: {
    HETZNER_API_TOKEN: 'test-token',
    HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
    HETZNER_DEFAULT_LOCATION: 'nbg1',
    HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
    HETZNER_SSH_KEY_NAME: 'default',
  },
}));

// Mock ProvisioningService
jest.mock('../../../src/services/provisioningService', () => ({
  ProvisioningService: jest.fn().mockImplementation(() => ({
    provisionServer: jest.fn(),
    getServerByWorkspace: jest.fn(),
    stopServer: jest.fn(),
    startServer: jest.fn(),
    deleteServer: jest.fn(),
    retryProvision: jest.fn(),
  })),
}));

// Mock BootstrapService
jest.mock('../../../src/services/bootstrapService', () => ({
  BootstrapService: jest.fn().mockImplementation(() => ({
    bootstrapServer: jest.fn(),
  })),
}));

// Mock HetznerConnector
jest.mock('../../../src/connectors/hetznerConnector', () => ({
  HetznerConnector: jest.fn().mockImplementation(() => ({
    createServer: jest.fn(),
    getServer: jest.fn(),
    deleteServer: jest.fn(),
    powerAction: jest.fn(),
  })),
}));

// Mock ServerStatusService
jest.mock('../../../src/services/serverStatusService', () => ({
  ServerStatusService: jest.fn().mockImplementation(() => ({
    getStatus: jest.fn(),
  })),
}));

import { query } from '../../../src/config/database';
import { env } from '../../../src/config/env';
import { serverRoutes, serverAdminRoutes, approveUser, deriveSlugFromEmail } from '../../../src/routes/servers';

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockEnv = env as jest.Mocked<typeof env>;

/**
 * Create a test Express app for admin routes with simulated auth.
 */
function createAdminTestApp(userId?: string) {
  const app = express();
  app.use(express.json());

  if (userId) {
    app.use((req, _res, next) => {
      req.userId = userId;
      next();
    });
  }

  app.use('/api/admin', serverAdminRoutes);
  app.use(errorHandler);
  return app;
}

/**
 * Create a test Express app for user server routes with simulated auth.
 */
function createUserTestApp(userId?: string) {
  const app = express();
  app.use(express.json());

  if (userId) {
    app.use((req, _res, next) => {
      req.userId = userId;
      next();
    });
  }

  app.use('/api/workspaces/:wsId/server', serverRoutes);
  app.use(errorHandler);
  return app;
}

describe('Server Routes - Admin Role Requirement (Req 8.4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Restore HETZNER_API_TOKEN for tests that don't test 503
    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });

  it('should return 403 Forbidden when user is not an admin', async () => {
    const app = createAdminTestApp('user-regular');

    // The requireAdmin middleware queries the users table
    mockQuery.mockResolvedValueOnce({
      rows: [{ role: 'user' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    const res = await request(app)
      .post('/api/admin/users/some-user-id/approve')
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toBe('Admin access required');
  });

  it('should return 403 Forbidden when user does not exist in the database', async () => {
    const app = createAdminTestApp('nonexistent-user');

    // User not found in DB
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    const res = await request(app)
      .post('/api/admin/users/some-user-id/approve')
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('should return 403 for non-admin on stop server endpoint', async () => {
    const app = createAdminTestApp('user-regular');

    mockQuery.mockResolvedValueOnce({
      rows: [{ role: 'user' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    const res = await request(app)
      .post('/api/admin/servers/server-1/stop')
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('should return 403 for non-admin on start server endpoint', async () => {
    const app = createAdminTestApp('user-regular');

    mockQuery.mockResolvedValueOnce({
      rows: [{ role: 'user' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    const res = await request(app)
      .post('/api/admin/servers/server-1/start')
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('should return 403 for non-admin on delete server endpoint', async () => {
    const app = createAdminTestApp('user-regular');

    mockQuery.mockResolvedValueOnce({
      rows: [{ role: 'user' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    const res = await request(app)
      .delete('/api/admin/servers/server-1')
      .send();

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('Server Routes - Workspace Creation Failure Rollback (Req 8.7)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });

  it('should keep user in pending_approval status when workspace creation fails', async () => {
    // Test the approveUser function directly to verify rollback behavior
    // 1. Query user - returns valid pending_approval user
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-1', email: 'test@example.com', status: 'pending_approval' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // 2. Check for existing workspace - none found
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // 3. Workspace INSERT fails (e.g., database error)
    mockQuery.mockRejectedValueOnce(new Error('unique_violation: duplicate key value'));

    await expect(approveUser('user-1')).rejects.toThrow(ValidationError);

    // Verify user status is NOT updated — no UPDATE query for user status was called
    const updateCalls = mockQuery.mock.calls.filter(
      (call) => typeof call[0] === 'string' && call[0].includes("UPDATE users SET status"),
    );
    expect(updateCalls.length).toBe(0);
  });

  it('should return error with workspace creation failure details', async () => {
    // Query user
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-2', email: 'alice@company.com', status: 'pending_approval' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // Check existing workspace - none
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // Workspace INSERT fails
    mockQuery.mockRejectedValueOnce(new Error('connection refused'));

    try {
      await approveUser('user-2');
      fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.message).toBe('Workspace creation failed');
      expect(err.details.userId).toBe('user-2');
      expect(err.details.reason).toContain('connection refused');
    }
  });
});

describe('Server Routes - Missing API Token → 503 (Req 9.5)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 503 on user server route when HETZNER_API_TOKEN is empty', async () => {
    // Set token to empty to trigger the requireHetznerConfig middleware
    (mockEnv as any).HETZNER_API_TOKEN = '';

    const app = createUserTestApp('user-1');

    const res = await request(app)
      .get('/api/workspaces/ws-1/server');

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('CATALOG_UNAVAILABLE');
    expect(res.body.error.message).toBe('Hetzner integration is not configured');

    // Restore for other tests
    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });

  it('should return 503 on admin routes when HETZNER_API_TOKEN is empty', async () => {
    (mockEnv as any).HETZNER_API_TOKEN = '';

    const app = createAdminTestApp('admin-user');

    const res = await request(app)
      .post('/api/admin/users/some-user/approve')
      .send({});

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('CATALOG_UNAVAILABLE');
    expect(res.body.error.message).toBe('Hetzner integration is not configured');

    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });

  it('should return 503 on admin stop endpoint when HETZNER_API_TOKEN is empty', async () => {
    (mockEnv as any).HETZNER_API_TOKEN = '';

    const app = createAdminTestApp('admin-user');

    const res = await request(app)
      .post('/api/admin/servers/server-1/stop')
      .send({});

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('CATALOG_UNAVAILABLE');

    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });
});

describe('Server Routes - UNIQUE Constraint Violation Handling (Req 7.2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (mockEnv as any).HETZNER_API_TOKEN = 'test-token';
  });

  it('should handle UNIQUE constraint violation when workspace already has a server', async () => {
    // Query user - valid pending_approval
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-dup', email: 'dup@example.com', status: 'pending_approval' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // Check for existing workspace - found one
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'ws-existing' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // getServerByWorkspace — the ProvisioningService returns an existing server
    // Since we mock ProvisioningService, we need to adjust this test
    // The route relies on the approveUser function which creates the service internally.
    // The approveUser function will query for existing Server_Record via provisioningService.getServerByWorkspace

    // Mock the ProvisioningService.getServerByWorkspace to return an existing server
    const { ProvisioningService } = require('../../../src/services/provisioningService');
    ProvisioningService.mockImplementation(() => ({
      getServerByWorkspace: jest.fn().mockResolvedValue({
        id: 'existing-server',
        hetzner_server_id: 12345,
        ipv4_address: '1.2.3.4',
        ipv6_address: '::1',
        status: 'running',
        server_type: 'cx22',
      }),
      provisionServer: jest.fn(),
    }));

    // UPDATE user status to approved
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 1,
      command: 'UPDATE',
      oid: 0,
      fields: [],
    });

    const result = await approveUser('user-dup');

    // Should return existing server details without re-provisioning (idempotent)
    expect(result.server.serverId).toBe('existing-server');
    expect(result.server.status).toBe('running');
    expect(result.server.hetznerServerId).toBe(12345);
  });

  it('should handle workspace INSERT UNIQUE constraint (slug collision)', async () => {
    // Query user
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-slug', email: 'john@example.com', status: 'pending_approval' }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // Check existing workspace - none
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    });

    // Workspace INSERT fails with UNIQUE constraint violation
    const uniqueError = new Error('duplicate key value violates unique constraint "workspaces_slug_key"');
    (uniqueError as any).code = '23505';
    mockQuery.mockRejectedValueOnce(uniqueError);

    try {
      await approveUser('user-slug');
      fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.message).toBe('Workspace creation failed');
      expect(err.details.reason).toContain('unique constraint');
    }
  });
});
