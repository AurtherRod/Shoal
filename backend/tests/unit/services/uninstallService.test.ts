import { AppError } from '../../../src/utils/errors';

// Mock dependencies
const mockDbQuery = jest.fn();
jest.mock('../../../src/config/database', () => ({
  query: (...args: unknown[]) => mockDbQuery(...args),
}));

const mockRemoveService = jest.fn();
jest.mock('../../../src/services/orchestratorService', () => ({
  removeService: (...args: unknown[]) => mockRemoveService(...args),
}));

const mockDropAppTables = jest.fn();
jest.mock('../../../src/services/databaseService', () => ({
  dropAppTables: (...args: unknown[]) => mockDropAppTables(...args),
}));

const mockRelease = jest.fn();
jest.mock('../../../src/services/memoryService', () => ({
  release: (...args: unknown[]) => mockRelease(...args),
}));

// Mock child_process exec via util.promisify
const mockExecAsync = jest.fn();
jest.mock('child_process', () => ({
  exec: jest.fn(),
}));
jest.mock('util', () => {
  const actual = jest.requireActual('util');
  return {
    ...actual,
    promisify: () => (...args: unknown[]) => mockExecAsync(...args),
  };
});

// Import after mocks are set up
import { uninstallApp, archiveVolume } from '../../../src/services/uninstallService';

describe('uninstallService', () => {
  const workspaceId = 'ws-123';
  const appInstanceId = 'app-456';
  const instanceRow = {
    id: appInstanceId,
    app_name: 'twenty',
    swarm_service_id: 'svc-789',
    volume_path: '/var/lib/shoal/volumes/ws-123/twenty',
    status: 'running',
    db_schema_name: 'ws_test',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
  });

  function setupSuccessfulPath() {
    // Fetch app instance
    mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
    // removeService succeeds
    mockRemoveService.mockResolvedValueOnce(undefined);
    // dropAppTables succeeds
    mockDropAppTables.mockResolvedValueOnce(undefined);
    // archiveVolume exec calls succeed (mkdir + tar+openssl + rm)
    mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
    // release succeeds
    mockRelease.mockResolvedValueOnce(undefined);
    // Delete app_connectors
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
    // Delete app_instances
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
  }

  describe('uninstallApp', () => {
    it('should successfully uninstall an app through all steps', async () => {
      setupSuccessfulPath();

      const result = await uninstallApp(workspaceId, appInstanceId);

      expect(result).toEqual({
        success: true,
        message: 'App twenty uninstalled successfully',
        app_id: appInstanceId,
        app_name: 'twenty',
      });

      // Verify steps were called
      expect(mockDbQuery).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        [appInstanceId, workspaceId]
      );
      expect(mockRemoveService).toHaveBeenCalledWith('svc-789');
      expect(mockDropAppTables).toHaveBeenCalledWith('ws_test', 'twenty');
      expect(mockRelease).toHaveBeenCalledWith(appInstanceId);
      // Delete connector
      expect(mockDbQuery).toHaveBeenCalledWith(
        'DELETE FROM app_connectors WHERE app_instance_id = $1',
        [appInstanceId]
      );
      // Delete instance record
      expect(mockDbQuery).toHaveBeenCalledWith(
        'DELETE FROM app_instances WHERE id = $1',
        [appInstanceId]
      );
    });

    it('should throw NotFoundError when app instance does not exist', async () => {
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(uninstallApp(workspaceId, appInstanceId)).rejects.toThrow('App instance not found');
    });

    it('should mark as removal-pending and throw on service removal failure', async () => {
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
      // removeService fails
      mockRemoveService.mockRejectedValueOnce(new Error('Docker daemon unavailable'));
      // markRemovalPending query
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      try {
        await uninstallApp(workspaceId, appInstanceId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appErr = error as AppError;
        expect(appErr.code).toBe('ORCHESTRATOR_ERROR');
        expect(appErr.message).toContain('step 1');
        expect(appErr.message).toContain('service removal');
        expect(appErr.details.step).toBe(1);
        expect(appErr.details.stepName).toBe('service_removal');
      }

      // Verify removal-pending was set
      expect(mockDbQuery).toHaveBeenCalledWith(
        expect.stringContaining("status = 'removal-pending'"),
        [appInstanceId]
      );
    });

    it('should mark as removal-pending and throw on table cleanup failure', async () => {
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
      // removeService succeeds
      mockRemoveService.mockResolvedValueOnce(undefined);
      // dropAppTables fails
      mockDropAppTables.mockRejectedValueOnce(new Error('Permission denied'));
      // markRemovalPending query
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      try {
        await uninstallApp(workspaceId, appInstanceId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appErr = error as AppError;
        expect(appErr.code).toBe('DATABASE_ERROR');
        expect(appErr.message).toContain('step 3');
        expect(appErr.details.step).toBe(3);
        expect(appErr.details.stepName).toBe('table_cleanup');
      }
    });

    it('should mark as removal-pending and throw on volume archival failure', async () => {
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
      // removeService succeeds
      mockRemoveService.mockResolvedValueOnce(undefined);
      // dropAppTables succeeds
      mockDropAppTables.mockResolvedValueOnce(undefined);
      // archiveVolume exec fails on first call (mkdir)
      mockExecAsync.mockRejectedValueOnce(new Error('tar: No such file'));
      // markRemovalPending query
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      try {
        await uninstallApp(workspaceId, appInstanceId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appErr = error as AppError;
        expect(appErr.code).toBe('ORCHESTRATOR_ERROR');
        expect(appErr.message).toContain('step 4');
        expect(appErr.details.step).toBe(4);
        expect(appErr.details.stepName).toBe('volume_archival');
      }
    });

    it('should mark as removal-pending and throw on memory release failure', async () => {
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
      // removeService succeeds
      mockRemoveService.mockResolvedValueOnce(undefined);
      // dropAppTables succeeds
      mockDropAppTables.mockResolvedValueOnce(undefined);
      // archiveVolume succeeds
      mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
      // release fails
      mockRelease.mockRejectedValueOnce(new Error('DB connection lost'));
      // markRemovalPending query
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      try {
        await uninstallApp(workspaceId, appInstanceId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appErr = error as AppError;
        expect(appErr.code).toBe('DATABASE_ERROR');
        expect(appErr.message).toContain('step 5');
        expect(appErr.details.step).toBe(5);
        expect(appErr.details.stepName).toBe('memory_release');
      }
    });

    it('should mark as removal-pending and throw on connector deregistration failure', async () => {
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceRow], rowCount: 1 });
      // removeService succeeds
      mockRemoveService.mockResolvedValueOnce(undefined);
      // dropAppTables succeeds
      mockDropAppTables.mockResolvedValueOnce(undefined);
      // archiveVolume succeeds
      mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
      // release succeeds
      mockRelease.mockResolvedValueOnce(undefined);
      // Delete connector fails
      mockDbQuery.mockRejectedValueOnce(new Error('Foreign key violation'));
      // markRemovalPending query
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      try {
        await uninstallApp(workspaceId, appInstanceId);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        const appErr = error as AppError;
        expect(appErr.code).toBe('DATABASE_ERROR');
        expect(appErr.message).toContain('step 6');
        expect(appErr.details.step).toBe(6);
        expect(appErr.details.stepName).toBe('connector_deregistration');
      }
    });

    it('should skip Docker service removal if swarm_service_id is null', async () => {
      const instanceWithNoService = { ...instanceRow, swarm_service_id: null };
      // Fetch instance
      mockDbQuery.mockResolvedValueOnce({ rows: [instanceWithNoService], rowCount: 1 });
      // dropAppTables succeeds
      mockDropAppTables.mockResolvedValueOnce(undefined);
      // archiveVolume succeeds
      mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
      // release succeeds
      mockRelease.mockResolvedValueOnce(undefined);
      // Delete connector
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      // Delete instance
      mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

      const result = await uninstallApp(workspaceId, appInstanceId);

      expect(result.success).toBe(true);
      expect(mockRemoveService).not.toHaveBeenCalled();
    });

    it('should delete app_instances record on successful uninstall', async () => {
      setupSuccessfulPath();

      await uninstallApp(workspaceId, appInstanceId);

      expect(mockDbQuery).toHaveBeenCalledWith(
        'DELETE FROM app_instances WHERE id = $1',
        [appInstanceId]
      );
    });
  });

  describe('archiveVolume', () => {
    it('should create backup directory, archive, encrypt, and purge volume', async () => {
      mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });

      const result = await archiveVolume(
        '/var/lib/shoal/volumes/ws-123/twenty',
        'ws-123',
        'twenty'
      );

      // Should have called exec 3 times: mkdir, tar+openssl, rm
      expect(mockExecAsync).toHaveBeenCalledTimes(3);
      // mkdir call
      expect(mockExecAsync).toHaveBeenCalledWith(
        expect.stringContaining('mkdir -p /var/lib/shoal/backups/ws-123')
      );
      // tar + openssl call
      expect(mockExecAsync).toHaveBeenCalledWith(
        expect.stringContaining('tar -cf -')
      );
      // rm call
      expect(mockExecAsync).toHaveBeenCalledWith(
        expect.stringContaining('rm -rf')
      );
      // Result should be a backup file path
      expect(result).toContain('/var/lib/shoal/backups/ws-123/twenty_');
      expect(result).toContain('.tar.enc');
    });

    it('should throw if mkdir command fails', async () => {
      mockExecAsync.mockRejectedValueOnce(new Error('Permission denied'));

      await expect(
        archiveVolume('/var/lib/shoal/volumes/ws-123/twenty', 'ws-123', 'twenty')
      ).rejects.toThrow('Permission denied');
    });
  });
});
