import { stopApp, restartApp, getStatus } from '../../../src/services/lifecycleService';
import { NotFoundError, OrchestratorError } from '../../../src/utils/errors';

// Mock dependencies
jest.mock('../../../src/config/database');
jest.mock('../../../src/services/orchestratorService');
jest.mock('../../../src/services/memoryService');

import { query } from '../../../src/config/database';
import { scaleService, getServiceStatus } from '../../../src/services/orchestratorService';
import { release } from '../../../src/services/memoryService';

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockScaleService = scaleService as jest.MockedFunction<typeof scaleService>;
const mockGetServiceStatus = getServiceStatus as jest.MockedFunction<typeof getServiceStatus>;
const mockRelease = release as jest.MockedFunction<typeof release>;

const WORKSPACE_ID = 'ws-123';
const INSTANCE_ID = 'inst-456';
const SERVICE_ID = 'svc-789';

const makeInstance = (overrides: Record<string, unknown> = {}) => ({
  id: INSTANCE_ID,
  workspace_id: WORKSPACE_ID,
  app_name: 'twenty',
  status: 'running',
  swarm_service_id: SERVICE_ID,
  subdomain_url: 'https://twenty-myws.shoalai.cloud',
  memory_limit_mb: 1024,
  ...overrides,
});

describe('lifecycleService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('stopApp', () => {
    it('should scale service to 0, update status to stopped, and release memory', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any) // getAppInstance
        .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // UPDATE status

      mockScaleService.mockResolvedValueOnce(undefined);
      mockRelease.mockResolvedValueOnce(undefined);

      const result = await stopApp(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('stopped');
      expect(result.message).toBe('App instance stopped successfully');
      expect(mockScaleService).toHaveBeenCalledWith(SERVICE_ID, 0);
      expect(mockRelease).toHaveBeenCalledWith(INSTANCE_ID);
      expect(mockQuery).toHaveBeenCalledTimes(2);
    });

    it('should return success without calling orchestrator if already stopped', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeInstance({ status: 'stopped' })],
        rowCount: 1,
      } as any);

      const result = await stopApp(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('stopped');
      expect(result.message).toBe('App instance is already stopped');
      expect(mockScaleService).not.toHaveBeenCalled();
      expect(mockRelease).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError if instance does not exist', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);

      await expect(stopApp(WORKSPACE_ID, 'nonexistent')).rejects.toThrow('App instance not found');
    });

    it('should throw OrchestratorError and preserve state on orchestrator failure', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any);
      mockScaleService.mockRejectedValueOnce(new OrchestratorError('Docker unreachable'));

      await expect(stopApp(WORKSPACE_ID, INSTANCE_ID)).rejects.toThrow('Docker unreachable');

      // Verify status was NOT updated (only 1 query for getAppInstance)
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockRelease).not.toHaveBeenCalled();
    });

    it('should throw OrchestratorError if no swarm_service_id', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeInstance({ swarm_service_id: null })],
        rowCount: 1,
      } as any);

      await expect(stopApp(WORKSPACE_ID, INSTANCE_ID)).rejects.toThrow('No swarm service ID associated with this instance');
    });
  });

  describe('restartApp', () => {
    it('should scale to 1 replica and set status to running when stopped', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [makeInstance({ status: 'stopped' })], rowCount: 1 } as any)
        .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // UPDATE status

      mockScaleService.mockResolvedValueOnce(undefined);

      const result = await restartApp(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('running');
      expect(result.message).toBe('App instance restarted from stopped state');
      expect(mockScaleService).toHaveBeenCalledWith(SERVICE_ID, 1);
    });

    it('should restart running service (scale 0 then 1) and retain running status', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [makeInstance({ status: 'running' })], rowCount: 1 } as any)
        .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // UPDATE updated_at

      mockScaleService
        .mockResolvedValueOnce(undefined) // scale to 0
        .mockResolvedValueOnce(undefined); // scale to 1

      const result = await restartApp(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('running');
      expect(result.message).toBe('App instance restarted successfully');
      expect(mockScaleService).toHaveBeenCalledTimes(2);
      expect(mockScaleService).toHaveBeenNthCalledWith(1, SERVICE_ID, 0);
      expect(mockScaleService).toHaveBeenNthCalledWith(2, SERVICE_ID, 1);
    });

    it('should throw NotFoundError if instance does not exist', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);

      await expect(restartApp(WORKSPACE_ID, 'nonexistent')).rejects.toThrow('App instance not found');
    });

    it('should throw OrchestratorError and preserve state on failure', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance({ status: 'stopped' })], rowCount: 1 } as any);
      mockScaleService.mockRejectedValueOnce(new OrchestratorError('Docker timeout'));

      await expect(restartApp(WORKSPACE_ID, INSTANCE_ID)).rejects.toThrow('Docker timeout');

      // Status should NOT have been updated (only 1 query for getAppInstance)
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    it('should throw OrchestratorError if no swarm_service_id', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeInstance({ swarm_service_id: null })],
        rowCount: 1,
      } as any);

      await expect(restartApp(WORKSPACE_ID, INSTANCE_ID)).rejects.toThrow('No swarm service ID associated with this instance');
    });
  });

  describe('getStatus', () => {
    it('should return live status and memory usage from orchestrator', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any);
      mockGetServiceStatus.mockResolvedValueOnce({ state: 'running', memoryUsageMb: 512 });

      const result = await getStatus(WORKSPACE_ID, INSTANCE_ID);

      expect(result).toEqual({
        id: INSTANCE_ID,
        app_name: 'twenty',
        status: 'running',
        memory_usage_mb: 512,
        subdomain_url: 'https://twenty-myws.shoalai.cloud',
      });
      expect(mockGetServiceStatus).toHaveBeenCalledWith(SERVICE_ID);
    });

    it('should return stopped status from orchestrator', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any);
      mockGetServiceStatus.mockResolvedValueOnce({ state: 'stopped', memoryUsageMb: 0 });

      const result = await getStatus(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('stopped');
      expect(result.memory_usage_mb).toBe(0);
    });

    it('should return error status from orchestrator', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any);
      mockGetServiceStatus.mockResolvedValueOnce({ state: 'error', memoryUsageMb: 0 });

      const result = await getStatus(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('error');
    });

    it('should throw NotFoundError if instance does not exist', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);

      await expect(getStatus(WORKSPACE_ID, 'nonexistent')).rejects.toThrow('App instance not found');
    });

    it('should throw OrchestratorError on orchestrator failure', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [makeInstance()], rowCount: 1 } as any);
      mockGetServiceStatus.mockRejectedValueOnce(new OrchestratorError('Connection refused'));

      await expect(getStatus(WORKSPACE_ID, INSTANCE_ID)).rejects.toThrow('Connection refused');
    });

    it('should return DB status with 0 memory when no swarm_service_id', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeInstance({ swarm_service_id: null })],
        rowCount: 1,
      } as any);

      const result = await getStatus(WORKSPACE_ID, INSTANCE_ID);

      expect(result.status).toBe('running');
      expect(result.memory_usage_mb).toBe(0);
      expect(mockGetServiceStatus).not.toHaveBeenCalled();
    });
  });
});
