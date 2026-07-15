import {
  getAvailableBudget,
  canDeploy,
  allocate,
  release,
  checkVpsThreshold,
  preDeploymentCheck,
  getMemoryStatus,
  constants,
  _setDockerInstance,
} from '../../../src/services/memoryService';
import { query } from '../../../src/config/database';
import { ResourceExhaustedError, ResourceVerificationUnavailableError } from '../../../src/utils/errors';

// Mock database
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock env
jest.mock('../../../src/config/env', () => ({
  env: {
    DOCKER_SOCKET_PATH: '/var/run/docker.sock',
    NODE_ENV: 'test',
  },
}));

const mockQuery = query as jest.MockedFunction<typeof query>;

describe('memoryService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('constants', () => {
    it('should define correct memory budget constants', () => {
      expect(constants.TOTAL_VPS_RAM_MB).toBe(8192);
      expect(constants.INFRASTRUCTURE_RESERVED_MB).toBe(2048);
      expect(constants.APP_BUDGET_MB).toBe(6144);
      expect(constants.VPS_THRESHOLD_PERCENT).toBe(0.9);
      expect(constants.VPS_THRESHOLD_MB).toBe(7372);
    });
  });

  describe('getAvailableBudget', () => {
    it('should return full budget when no apps are running', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '0' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const available = await getAvailableBudget();
      expect(available).toBe(6144);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('SUM(memory_limit_mb)')
      );
    });

    it('should subtract allocated memory from budget', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '2560' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const available = await getAvailableBudget();
      expect(available).toBe(6144 - 2560);
    });

    it('should return negative if over-allocated', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '7000' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const available = await getAvailableBudget();
      expect(available).toBe(6144 - 7000);
    });

    it('should query only running and deploying instances', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '1024' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await getAvailableBudget();
      const calledQuery = mockQuery.mock.calls[0][0] as string;
      expect(calledQuery).toContain("status IN ('running', 'deploying')");
    });
  });

  describe('canDeploy', () => {
    it('should return true when budget allows deployment', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '1024' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await canDeploy(1024);
      expect(result).toBe(true);
    });

    it('should return true when request exactly equals available', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '5120' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      // Available = 6144 - 5120 = 1024
      const result = await canDeploy(1024);
      expect(result).toBe(true);
    });

    it('should return false when request exceeds available budget', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '5632' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      // Available = 6144 - 5632 = 512
      const result = await canDeploy(1024);
      expect(result).toBe(false);
    });

    it('should return false when no budget left', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '6144' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const result = await canDeploy(1);
      expect(result).toBe(false);
    });
  });

  describe('allocate', () => {
    it('should update the instance memory_limit_mb', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'UPDATE',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await allocate('instance-123', 1024);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE app_instances SET memory_limit_mb'),
        [1024, 'instance-123']
      );
    });
  });

  describe('release', () => {
    it('should update instance status to stopped', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'UPDATE',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await release('instance-456');
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("SET status = 'stopped'"),
        ['instance-456']
      );
    });
  });

  describe('checkVpsThreshold', () => {
    afterEach(() => {
      _setDockerInstance(null);
    });

    it('should throw ResourceVerificationUnavailableError when Docker is unreachable', async () => {
      const mockDocker = {
        info: jest.fn().mockRejectedValue(new Error('Connection refused')),
      };
      _setDockerInstance(mockDocker as any);

      await expect(checkVpsThreshold()).rejects.toMatchObject({
        code: 'RESOURCE_VERIFICATION_UNAVAILABLE',
      });
    });

    it('should return blocked=false when usage is below threshold', async () => {
      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([
          { Id: 'container-1' },
        ]),
        getContainer: jest.fn().mockReturnValue({
          stats: jest.fn().mockResolvedValue({
            memory_stats: { usage: 512 * 1024 * 1024 }, // 512 MB
          }),
        }),
      };
      _setDockerInstance(mockDocker as any);

      const result = await checkVpsThreshold();
      // Container usage: 512 MB + infrastructure: 2048 MB = 2560 MB (below 7372)
      expect(result.blocked).toBe(false);
      expect(result.usageMb).toBe(2560);
    });

    it('should return blocked=true when usage exceeds 90% threshold', async () => {
      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([
          { Id: 'container-1' },
          { Id: 'container-2' },
        ]),
        getContainer: jest.fn().mockReturnValue({
          stats: jest.fn().mockResolvedValue({
            memory_stats: { usage: 3000 * 1024 * 1024 }, // 3000 MB each
          }),
        }),
      };
      _setDockerInstance(mockDocker as any);

      const result = await checkVpsThreshold();
      // Container usage: 6000 MB + infrastructure: 2048 MB = 8048 MB (above 7372)
      expect(result.blocked).toBe(true);
      expect(result.usageMb).toBe(8048);
    });

    it('should handle containers that fail to return stats', async () => {
      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([
          { Id: 'container-1' },
          { Id: 'container-2' },
        ]),
        getContainer: jest.fn()
          .mockReturnValueOnce({
            stats: jest.fn().mockResolvedValue({
              memory_stats: { usage: 256 * 1024 * 1024 },
            }),
          })
          .mockReturnValueOnce({
            stats: jest.fn().mockRejectedValue(new Error('Not found')),
          }),
      };
      _setDockerInstance(mockDocker as any);

      const result = await checkVpsThreshold();
      // Only first container counted: 256 MB + infrastructure: 2048 MB = 2304 MB
      expect(result.blocked).toBe(false);
      expect(result.usageMb).toBe(2304);
    });

    it('should handle empty container list', async () => {
      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([]),
      };
      _setDockerInstance(mockDocker as any);

      const result = await checkVpsThreshold();
      // No containers: 0 MB + infrastructure: 2048 MB = 2048 MB
      expect(result.blocked).toBe(false);
      expect(result.usageMb).toBe(2048);
      expect(result.availableMb).toBe(7372 - 2048);
    });
  });

  describe('preDeploymentCheck', () => {
    afterEach(() => {
      _setDockerInstance(null);
    });

    it('should pass when budget is available and VPS is below threshold', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '1024' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([]),
      };
      _setDockerInstance(mockDocker as any);

      await expect(preDeploymentCheck(1024)).resolves.toBeUndefined();
    });

    it('should throw ResourceExhaustedError when budget is insufficient', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '6000' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      await expect(preDeploymentCheck(1024)).rejects.toMatchObject({
        code: 'RESOURCE_EXHAUSTED',
      });
    });

    it('should throw ResourceExhaustedError when VPS threshold exceeded', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '1024' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const mockDocker = {
        info: jest.fn().mockResolvedValue({ MemTotal: 8192 * 1024 * 1024 }),
        listContainers: jest.fn().mockResolvedValue([
          { Id: 'container-1' },
        ]),
        getContainer: jest.fn().mockReturnValue({
          stats: jest.fn().mockResolvedValue({
            memory_stats: { usage: 6000 * 1024 * 1024 },
          }),
        }),
      };
      _setDockerInstance(mockDocker as any);

      await expect(preDeploymentCheck(1024)).rejects.toMatchObject({
        code: 'RESOURCE_EXHAUSTED',
      });
    });

    it('should throw ResourceVerificationUnavailableError when Docker unreachable', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '1024' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const mockDocker = {
        info: jest.fn().mockRejectedValue(new Error('ENOENT')),
      };
      _setDockerInstance(mockDocker as any);

      await expect(preDeploymentCheck(1024)).rejects.toMatchObject({
        code: 'RESOURCE_VERIFICATION_UNAVAILABLE',
      });
    });
  });

  describe('getMemoryStatus', () => {
    it('should return correct memory status summary', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '2560', running_count: '3' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const status = await getMemoryStatus();
      expect(status).toEqual({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 2560,
        availableBudgetMb: 6144 - 2560,
        runningInstances: 3,
      });
    });

    it('should return full budget when no apps are running', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ total_allocated: '0', running_count: '0' }],
        command: '',
        rowCount: 1,
        oid: 0,
        fields: [],
      });

      const status = await getMemoryStatus();
      expect(status).toEqual({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });
    });
  });
});
