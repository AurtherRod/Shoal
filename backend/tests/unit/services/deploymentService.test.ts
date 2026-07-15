import { deployApp } from '../../../src/services/deploymentService';

// Mock all external dependencies
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

jest.mock('../../../src/services/memoryService', () => ({
  preDeploymentCheck: jest.fn(),
  allocate: jest.fn(),
}));

jest.mock('../../../src/services/orchestratorService', () => ({
  createService: jest.fn(),
  removeService: jest.fn(),
  getServiceStatus: jest.fn(),
}));

jest.mock('../../../src/services/databaseService', () => ({
  createAppTables: jest.fn(),
  dropAppTables: jest.fn(),
}));

import { query } from '../../../src/config/database';
import { preDeploymentCheck, allocate } from '../../../src/services/memoryService';
import { createService, removeService, getServiceStatus } from '../../../src/services/orchestratorService';
import { createAppTables, dropAppTables } from '../../../src/services/databaseService';

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockPreDeploymentCheck = preDeploymentCheck as jest.MockedFunction<typeof preDeploymentCheck>;
const mockAllocate = allocate as jest.MockedFunction<typeof allocate>;
const mockCreateService = createService as jest.MockedFunction<typeof createService>;
const mockRemoveService = removeService as jest.MockedFunction<typeof removeService>;
const mockGetServiceStatus = getServiceStatus as jest.MockedFunction<typeof getServiceStatus>;
const mockCreateAppTables = createAppTables as jest.MockedFunction<typeof createAppTables>;
const mockDropAppTables = dropAppTables as jest.MockedFunction<typeof dropAppTables>;

describe('deploymentService', () => {
  const workspaceId = 'ws-123';
  const appName = 'twenty';

  const catalogRow = {
    app_name: 'twenty',
    memory_mb: 1024,
    docker_image: 'twentycrm/twenty',
    image_tag: 'latest',
    default_env: { SOME_VAR: 'value' },
  };

  const workspaceRow = {
    slug: 'my-workspace',
    db_schema_name: 'ws_my_workspace',
    db_role_name: 'role_ws_my_workspace',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function setupSuccessfulDeployment() {
    // Catalog lookup
    mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
    // Duplicate check
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
    // Memory check passes
    mockPreDeploymentCheck.mockResolvedValueOnce(undefined);
    // Workspace lookup
    mockQuery.mockResolvedValueOnce({ rows: [workspaceRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
    // Insert app instance
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'instance-1' }], rowCount: 1, command: '', oid: 0, fields: [] } as any);
    // Allocate memory
    mockAllocate.mockResolvedValueOnce(undefined);
    // Create app tables
    mockCreateAppTables.mockResolvedValueOnce(undefined);
    // Create service
    mockCreateService.mockResolvedValueOnce('service-id-123');
    // Update with service ID
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);
    // Poll - running immediately
    mockGetServiceStatus.mockResolvedValueOnce({ state: 'running', memoryUsageMb: 512 });
    // Update status to running
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'instance-1',
        app_name: 'twenty',
        status: 'running',
        subdomain_url: 'https://twenty-my-workspace.shoalai.cloud',
        memory_limit_mb: 1024,
        deployed_at: '2024-01-01T00:00:00.000Z',
      }],
      rowCount: 1, command: '', oid: 0, fields: [],
    } as any);
    // Register connector
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);
  }

  describe('deployApp', () => {
    it('should successfully deploy an app', async () => {
      setupSuccessfulDeployment();

      const promise = deployApp(workspaceId, appName);

      // Advance timers for the poll sleep
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS);

      const result = await promise;

      expect(result).toEqual({
        id: 'instance-1',
        app_name: 'twenty',
        status: 'running',
        subdomain_url: 'https://twenty-my-workspace.shoalai.cloud',
        memory_limit_mb: 1024,
        deployed_at: '2024-01-01T00:00:00.000Z',
      });

      expect(mockPreDeploymentCheck).toHaveBeenCalledWith(1024);
      expect(mockCreateAppTables).toHaveBeenCalledWith('ws_my_workspace', 'twenty');
      expect(mockCreateService).toHaveBeenCalled();
    });

    it('should throw ValidationError if app is not in catalog', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);

      await expect(deployApp(workspaceId, 'unknown-app')).rejects.toMatchObject({
        name: 'ValidationError',
        message: expect.stringContaining('not in the catalog'),
      });
    });

    it('should throw ConflictError if app is already deployed', async () => {
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check - found existing
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'existing-id' }], rowCount: 1, command: '', oid: 0, fields: [] } as any);

      await expect(deployApp(workspaceId, appName)).rejects.toMatchObject({
        name: 'ConflictError',
        message: expect.stringContaining('already deployed'),
      });
    });

    it('should propagate ResourceExhaustedError from memory check', async () => {
      const { ResourceExhaustedError } = jest.requireActual('../../../src/utils/errors');
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
      // Memory check fails
      mockPreDeploymentCheck.mockRejectedValueOnce(
        new ResourceExhaustedError('Insufficient memory', { requiredMb: 1024, availableMb: 512 })
      );

      await expect(deployApp(workspaceId, appName)).rejects.toMatchObject({
        name: 'ResourceExhaustedError',
      });
    });

    it('should rollback on service creation failure', async () => {
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
      // Memory check passes
      mockPreDeploymentCheck.mockResolvedValueOnce(undefined);
      // Workspace lookup
      mockQuery.mockResolvedValueOnce({ rows: [workspaceRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Insert app instance
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'instance-1' }], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Allocate memory
      mockAllocate.mockResolvedValueOnce(undefined);
      // Create app tables
      mockCreateAppTables.mockResolvedValueOnce(undefined);
      // Create service fails
      mockCreateService.mockRejectedValueOnce(new Error('Docker unavailable'));
      // Rollback: drop tables, delete record
      mockDropAppTables.mockResolvedValueOnce(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);

      await expect(deployApp(workspaceId, appName)).rejects.toThrow('Docker unavailable');

      expect(mockDropAppTables).toHaveBeenCalledWith('ws_my_workspace', 'twenty');
      // Delete record should be called (last query mock)
      expect(mockQuery).toHaveBeenCalledWith(
        'DELETE FROM app_instances WHERE id = $1',
        ['instance-1']
      );
    });

    it('should rollback on deployment failure (error state)', async () => {
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
      // Memory check passes
      mockPreDeploymentCheck.mockResolvedValueOnce(undefined);
      // Workspace lookup
      mockQuery.mockResolvedValueOnce({ rows: [workspaceRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Insert app instance
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'instance-1' }], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Allocate memory
      mockAllocate.mockResolvedValueOnce(undefined);
      // Create app tables
      mockCreateAppTables.mockResolvedValueOnce(undefined);
      // Create service
      mockCreateService.mockResolvedValueOnce('service-id-123');
      // Update with service ID
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Poll - error state
      mockGetServiceStatus.mockResolvedValueOnce({ state: 'error', memoryUsageMb: 0 });
      // Rollback: remove service, drop tables, delete record
      mockRemoveService.mockResolvedValueOnce(undefined);
      mockDropAppTables.mockResolvedValueOnce(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);

      // Start the deployment and attach rejection handler immediately
      const resultPromise = deployApp(workspaceId, appName).catch((err) => err);

      await jest.runAllTimersAsync();

      const error = await resultPromise;

      expect(error).toMatchObject({ name: 'DeploymentFailedError' });
      expect(mockRemoveService).toHaveBeenCalledWith('service-id-123');
      expect(mockDropAppTables).toHaveBeenCalledWith('ws_my_workspace', 'twenty');
    });

    it('should throw DeploymentTimeoutError after 120s of polling', async () => {
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
      // Memory check passes
      mockPreDeploymentCheck.mockResolvedValueOnce(undefined);
      // Workspace lookup
      mockQuery.mockResolvedValueOnce({ rows: [workspaceRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Insert app instance
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'instance-1' }], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Allocate memory
      mockAllocate.mockResolvedValueOnce(undefined);
      // Create app tables
      mockCreateAppTables.mockResolvedValueOnce(undefined);
      // Create service
      mockCreateService.mockResolvedValueOnce('service-id-123');
      // Update with service ID
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Poll - always stopped (never becomes running)
      for (let i = 0; i < POLL_MAX_ITERATIONS; i++) {
        mockGetServiceStatus.mockResolvedValueOnce({ state: 'stopped', memoryUsageMb: 0 });
      }
      // Rollback: remove service, drop tables, delete record
      mockRemoveService.mockResolvedValueOnce(undefined);
      mockDropAppTables.mockResolvedValueOnce(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: '', oid: 0, fields: [] } as any);

      // Start the deployment and attach rejection handler immediately
      const resultPromise = deployApp(workspaceId, appName).catch((err) => err);

      await jest.runAllTimersAsync();

      const error = await resultPromise;

      expect(error).toMatchObject({ name: 'DeploymentTimeoutError' });
      expect(mockRemoveService).toHaveBeenCalledWith('service-id-123');
    });

    it('should throw ValidationError if workspace not found', async () => {
      // Catalog lookup
      mockQuery.mockResolvedValueOnce({ rows: [catalogRow], rowCount: 1, command: '', oid: 0, fields: [] } as any);
      // Duplicate check
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);
      // Memory check passes
      mockPreDeploymentCheck.mockResolvedValueOnce(undefined);
      // Workspace lookup - not found
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);

      await expect(deployApp(workspaceId, appName)).rejects.toMatchObject({
        name: 'ValidationError',
        message: 'Workspace not found',
      });
    });
  });
});

const POLL_INTERVAL_MS = 2000;
const POLL_MAX_ITERATIONS = 60;
