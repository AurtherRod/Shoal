import { ProvisioningService, BootstrapServiceInterface } from '../../../src/services/provisioningService';
import { HetznerConnector } from '../../../src/connectors/hetznerConnector';
import { ConflictError, ProvisioningTimeoutError } from '../../../src/utils/errors';

// Mock database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock environment config
jest.mock('../../../src/config/env', () => ({
  env: {
    HETZNER_DEFAULT_LOCATION: 'nbg1',
    HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
    HETZNER_SSH_KEY_NAME: 'default',
  },
}));

import { query } from '../../../src/config/database';

const mockQuery = query as jest.MockedFunction<typeof query>;

describe('ProvisioningService', () => {
  let service: ProvisioningService;
  let mockHetznerConnector: jest.Mocked<HetznerConnector>;
  let mockBootstrapService: jest.Mocked<BootstrapServiceInterface>;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    mockHetznerConnector = {
      createServer: jest.fn(),
      getServer: jest.fn(),
      deleteServer: jest.fn(),
      powerAction: jest.fn(),
    } as unknown as jest.Mocked<HetznerConnector>;

    mockBootstrapService = {
      bootstrapServer: jest.fn(),
    } as jest.Mocked<BootstrapServiceInterface>;

    service = new ProvisioningService(mockHetznerConnector, mockBootstrapService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('Retry count enforcement (3 attempts max) - Requirement 1.6', () => {
    it('should throw ConflictError when server.retry_count >= 3', async () => {
      const serverWithMaxRetries = {
        id: 'server-1',
        workspace_id: 'ws-1',
        hetzner_server_id: 100,
        server_name: 'test-server',
        ipv4_address: '1.2.3.4',
        ipv6_address: '::1',
        server_type: 'cx22',
        status: 'error',
        location: 'nbg1',
        error_output: 'previous failure',
        retry_count: 3,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      mockQuery.mockResolvedValueOnce({
        rows: [serverWithMaxRetries],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      await expect(service.retryProvision('server-1')).rejects.toThrow(ConflictError);

      mockQuery.mockResolvedValueOnce({
        rows: [serverWithMaxRetries],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      await expect(service.retryProvision('server-1')).rejects.toThrow('Maximum retry attempts reached');
    });

    it('should throw ConflictError when retry_count exceeds MAX_RETRY_ATTEMPTS', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{
          id: 'server-2',
          workspace_id: 'ws-2',
          hetzner_server_id: 200,
          server_name: 'test-server-2',
          ipv4_address: '5.6.7.8',
          ipv6_address: '::2',
          server_type: 'cx22',
          status: 'error',
          location: 'nbg1',
          error_output: null,
          retry_count: 5,
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
        }],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      await expect(service.retryProvision('server-2')).rejects.toThrow(ConflictError);
    });

    it('should allow retry when retry_count < 3', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [{
            id: 'server-3',
            workspace_id: 'ws-3',
            hetzner_server_id: 300,
            server_name: 'test-server-3',
            ipv4_address: '10.0.0.1',
            ipv6_address: '::3',
            server_type: 'cx22',
            status: 'error',
            location: 'nbg1',
            error_output: 'some error',
            retry_count: 2,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
          }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] })
        .mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'DELETE', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ slug: 'test-workspace' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-3-new' }],
          rowCount: 1,
          command: 'INSERT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] })
        .mockResolvedValue({ rows: [], rowCount: 0, command: 'UPDATE', oid: 0, fields: [] });

      mockHetznerConnector.createServer.mockResolvedValue({
        id: 500,
        name: 'test-workspace-server',
        status: 'initializing',
        public_net: { ipv4: { ip: '99.99.99.99' }, ipv6: { ip: '::99' } },
        server_type: { name: 'cx22' },
      });

      mockHetznerConnector.getServer.mockResolvedValue({
        id: 500,
        name: 'test-workspace-server',
        status: 'running',
        public_net: { ipv4: { ip: '99.99.99.99' }, ipv6: { ip: '::99' } },
        server_type: { name: 'cx22' },
      });

      mockBootstrapService.bootstrapServer.mockResolvedValue({ success: true });

      const promise = service.retryProvision('server-3');
      await jest.advanceTimersByTimeAsync(15000);
      const result = await promise;

      expect(result.status).toBe('running');
      expect(result.hetznerServerId).toBe(500);
    });
  });

  describe('5-minute timeout triggers error status - Requirement 1.7', () => {
    it('should throw ProvisioningTimeoutError when server does not reach running within 5 minutes', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [{ slug: 'timeout-workspace' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-timeout' }],
          rowCount: 1,
          command: 'INSERT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] })
        .mockResolvedValue({ rows: [], rowCount: 0, command: 'UPDATE', oid: 0, fields: [] });

      mockHetznerConnector.createServer.mockResolvedValue({
        id: 700,
        name: 'timeout-workspace-server',
        status: 'initializing',
        public_net: { ipv4: { ip: '10.10.10.10' }, ipv6: { ip: '::10' } },
        server_type: { name: 'cx22' },
      });

      // Always return non-running status
      mockHetznerConnector.getServer.mockResolvedValue({
        id: 700,
        name: 'timeout-workspace-server',
        status: 'initializing',
        public_net: { ipv4: { ip: '10.10.10.10' }, ipv6: { ip: '::10' } },
        server_type: { name: 'cx22' },
      });

      const promise = service.provisionServer('ws-timeout', 'cx22');

      // Attach catch handler before advancing timers to prevent unhandled rejection
      let caughtError: Error | undefined;
      const errorCatcher = promise.catch((err) => { caughtError = err; });

      // Advance time past 5 minutes
      for (let i = 0; i < 31; i++) {
        await jest.advanceTimersByTimeAsync(10000);
      }

      await errorCatcher;
      expect(caughtError).toBeInstanceOf(ProvisioningTimeoutError);
      expect(caughtError!.message).toContain('Server did not reach running status within 5 minutes');
    });

    it('should update server status to error on timeout', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [{ slug: 'err-workspace' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-err' }],
          rowCount: 1,
          command: 'INSERT',
          oid: 0,
          fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] })
        .mockResolvedValue({ rows: [], rowCount: 0, command: 'UPDATE', oid: 0, fields: [] });

      mockHetznerConnector.createServer.mockResolvedValue({
        id: 800,
        name: 'err-workspace-server',
        status: 'initializing',
        public_net: { ipv4: { ip: '20.20.20.20' }, ipv6: { ip: '::20' } },
        server_type: { name: 'cx22' },
      });

      mockHetznerConnector.getServer.mockResolvedValue({
        id: 800,
        name: 'err-workspace-server',
        status: 'initializing',
        public_net: { ipv4: { ip: '20.20.20.20' }, ipv6: { ip: '::20' } },
        server_type: { name: 'cx22' },
      });

      const promise = service.provisionServer('ws-err', 'cx22');
      const errorCatcher = promise.catch(() => { /* expected */ });

      for (let i = 0; i < 31; i++) {
        await jest.advanceTimersByTimeAsync(10000);
      }

      await errorCatcher;

      // Verify that the error update query was called with status 'error'
      const updateCalls = mockQuery.mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes("status = 'error'"),
      );
      expect(updateCalls.length).toBeGreaterThan(0);

      // Verify the error message stored includes the timeout message
      const errorUpdateCall = updateCalls[0];
      expect(errorUpdateCall[1]).toContain('Server did not reach running status within 5 minutes');
    });
  });

  describe('Action lock timeout and release - Requirement 3.7', () => {
    it('should reject concurrent actions on the same server within 5 minutes', async () => {
      const serverRecord = {
        id: 'server-lock',
        workspace_id: 'ws-lock',
        hetzner_server_id: 900,
        server_name: 'lock-server',
        ipv4_address: '30.30.30.30',
        ipv6_address: '::30',
        server_type: 'cx22',
        status: 'running' as const,
        location: 'nbg1',
        error_output: null,
        retry_count: 0,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      // getServerByIdOrThrow for stopServer
      mockQuery.mockResolvedValueOnce({
        rows: [serverRecord],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      // UPDATE status to stopping
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      // powerAction hangs - use a never-resolving promise to keep the lock held
      let resolveStop: (value: any) => void;
      mockHetznerConnector.powerAction.mockReturnValueOnce(
        new Promise((resolve) => { resolveStop = resolve; }),
      );

      // Start the first action - acquires the lock
      const stopPromise = service.stopServer('server-lock');

      // Allow microtasks to process (lock is acquired synchronously after await getServerByIdOrThrow)
      await jest.advanceTimersByTimeAsync(0);

      // Second action - getServerByIdOrThrow succeeds, but acquireLock should throw
      mockQuery.mockResolvedValueOnce({
        rows: [serverRecord],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      await expect(service.startServer('server-lock')).rejects.toThrow(ConflictError);

      // Verify error message mentions in-progress action
      mockQuery.mockResolvedValueOnce({
        rows: [serverRecord],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      await expect(service.startServer('server-lock')).rejects.toThrow('has an in-progress action');

      // Clean up
      resolveStop!({ action: { id: 1, status: 'running', progress: 0 } });
      await stopPromise;
    });

    it('should allow a second action after lock timeout of 5 minutes elapses', async () => {
      const serverRecord = {
        id: 'server-lock-timeout',
        workspace_id: 'ws-lock-2',
        hetzner_server_id: 950,
        server_name: 'lock-timeout-server',
        ipv4_address: '40.40.40.40',
        ipv6_address: '::40',
        server_type: 'cx22',
        status: 'running' as const,
        location: 'nbg1',
        error_output: null,
        retry_count: 0,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      // getServerByIdOrThrow for first stop
      mockQuery.mockResolvedValueOnce({
        rows: [serverRecord],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      // UPDATE status to stopping
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      // powerAction hangs indefinitely
      mockHetznerConnector.powerAction.mockReturnValueOnce(
        new Promise(() => { /* never resolves */ }),
      );

      // Start the first action - acquires the lock
      const stopPromise = service.stopServer('server-lock-timeout');
      stopPromise.catch(() => { /* prevent unhandled rejection */ });

      // Allow lock to be acquired
      await jest.advanceTimersByTimeAsync(0);

      // Advance time past 5 minutes (lock timeout)
      await jest.advanceTimersByTimeAsync(5 * 60 * 1000 + 1000);

      // Now try a second action - the lock should be overridden
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...serverRecord, status: 'stopping' }],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      // UPDATE status to deleting
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });
      // DELETE app_instances
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'DELETE', oid: 0, fields: [] });
      // DELETE server via Hetzner
      mockHetznerConnector.deleteServer.mockResolvedValue({
        action: { id: 2, status: 'success', progress: 100 },
      });
      // DELETE server record
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'DELETE', oid: 0, fields: [] });

      const result = await service.deleteServer('server-lock-timeout');
      expect(result.action).toBe('delete');
      expect(result.serverId).toBe('server-lock-timeout');
    });

    it('should release lock after action completes successfully', async () => {
      const serverRecord = {
        id: 'server-release',
        workspace_id: 'ws-release',
        hetzner_server_id: 1000,
        server_name: 'release-server',
        ipv4_address: '50.50.50.50',
        ipv6_address: '::50',
        server_type: 'cx22',
        status: 'running' as const,
        location: 'nbg1',
        error_output: null,
        retry_count: 0,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      // First stop action - succeeds immediately
      mockQuery.mockResolvedValueOnce({
        rows: [serverRecord],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });
      mockHetznerConnector.powerAction.mockResolvedValueOnce({
        action: { id: 10, status: 'running', progress: 0 },
      });

      await service.stopServer('server-release');

      // Second action on same server should succeed (lock was released)
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...serverRecord, status: 'off' }],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });
      mockHetznerConnector.powerAction.mockResolvedValueOnce({
        action: { id: 11, status: 'running', progress: 0 },
      });
      // pollUntilRunning - getServer returns running
      mockHetznerConnector.getServer.mockResolvedValueOnce({
        id: 1000,
        name: 'release-server',
        status: 'running',
        public_net: { ipv4: { ip: '50.50.50.50' }, ipv6: { ip: '::50' } },
        server_type: { name: 'cx22' },
      });
      // UPDATE status to running
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      const promise = service.startServer('server-release');
      await jest.advanceTimersByTimeAsync(15000);
      const result = await promise;

      expect(result.action).toBe('start');
      expect(result.status).toBe('running');
    });
  });
});
