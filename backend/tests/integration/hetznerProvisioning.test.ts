/**
 * Integration tests for Hetzner server provisioning flow.
 *
 * Tests end-to-end admin approval → workspace creation → server provisioning,
 * SSH bootstrap execution, and error scenarios.
 *
 * Requirements validated: 10.1, 10.2, 10.3, 10.4, 10.5
 */

// Mock database module
jest.mock('../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock environment config
jest.mock('../../src/config/env', () => ({
  env: {
    HETZNER_API_TOKEN: 'test-api-token',
    HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
    HETZNER_DEFAULT_LOCATION: 'nbg1',
    HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
    HETZNER_SSH_KEY_NAME: 'default',
    ACME_EMAIL: 'admin@test.com',
  },
}));

// Mock HetznerConnector
jest.mock('../../src/connectors/hetznerConnector', () => ({
  HetznerConnector: jest.fn().mockImplementation(() => ({
    createServer: jest.fn(),
    getServer: jest.fn(),
    deleteServer: jest.fn(),
    powerAction: jest.fn(),
  })),
}));

// Mock BootstrapService
jest.mock('../../src/services/bootstrapService', () => ({
  BootstrapService: jest.fn().mockImplementation(() => ({
    bootstrapServer: jest.fn(),
  })),
}));

import { query } from '../../src/config/database';
import { HetznerConnector } from '../../src/connectors/hetznerConnector';
import { BootstrapService } from '../../src/services/bootstrapService';
import { ProvisioningService } from '../../src/services/provisioningService';
import { approveUser } from '../../src/routes/servers';

const mockQuery = query as jest.MockedFunction<typeof query>;

describe('Integration: Hetzner Provisioning Flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('End-to-end admin approval flow (Req 10.1, 10.2, 10.3, 10.4, 10.5)', () => {
    it('should complete full flow: approval → workspace creation → server provisioning → bootstrap → running', async () => {
      // Get the mocked instances
      const MockedHetznerConnector = HetznerConnector as jest.MockedClass<typeof HetznerConnector>;
      const MockedBootstrapService = BootstrapService as jest.MockedClass<typeof BootstrapService>;

      // Configure HetznerConnector mock
      const mockConnectorInstance = {
        createServer: jest.fn().mockResolvedValue({
          id: 12345,
          name: 'testuser-server',
          status: 'initializing',
          public_net: { ipv4: { ip: '95.216.100.50' }, ipv6: { ip: '2a01:4f8::1' } },
          server_type: { name: 'cx22' },
        }),
        getServer: jest.fn().mockResolvedValue({
          id: 12345,
          name: 'testuser-server',
          status: 'running',
          public_net: { ipv4: { ip: '95.216.100.50' }, ipv6: { ip: '2a01:4f8::1' } },
          server_type: { name: 'cx22' },
        }),
        deleteServer: jest.fn(),
        powerAction: jest.fn(),
      };
      MockedHetznerConnector.mockImplementation(() => mockConnectorInstance as any);

      // Configure BootstrapService mock - simulates successful SSH bootstrap
      const mockBootstrapInstance = {
        bootstrapServer: jest.fn().mockResolvedValue({ success: true, output: 'BOOTSTRAP_COMPLETE' }),
      };
      MockedBootstrapService.mockImplementation(() => mockBootstrapInstance as any);

      // Set up database query mocks for the full flow
      mockQuery
        // 1. approveUser: Query user with pending_approval status
        .mockResolvedValueOnce({
          rows: [{ id: 'user-001', email: 'testuser@example.com', status: 'pending_approval' }],
          rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        // 2. approveUser: Check for existing workspace
        .mockResolvedValueOnce({
          rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [],
        })
        // 3. approveUser: Create workspace
        .mockResolvedValueOnce({
          rows: [{ id: 'ws-001' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        // 4. provisioningService.getServerByWorkspace: No existing server
        .mockResolvedValueOnce({
          rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [],
        })
        // 5. provisionServer: Get workspace slug
        .mockResolvedValueOnce({
          rows: [{ slug: 'testuser' }], rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        // 6. provisionServer: INSERT hetzner_servers record
        .mockResolvedValueOnce({
          rows: [{ id: 'server-001' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        // 7. provisionServer: UPDATE with hetzner details (initializing)
        .mockResolvedValueOnce({
          rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [],
        })
        // 8. provisionServer: UPDATE status to running (after bootstrap)
        .mockResolvedValue({
          rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [],
        });

      // Execute the full approval flow
      const promise = approveUser('user-001');

      // Advance timers to handle the polling interval (10s)
      await jest.advanceTimersByTimeAsync(15000);

      const result = await promise;

      // Verify the full flow completed
      expect(result.userId).toBe('user-001');
      expect(result.workspaceSlug).toBe('testuser');
      expect(result.server.status).toBe('running');
      expect(result.server.ipv4Address).toBe('95.216.100.50');
      expect(result.server.ipv6Address).toBe('2a01:4f8::1');
      expect(result.server.hetznerServerId).toBe(12345);
      expect(result.server.serverType).toBe('cx22');

      // Verify HetznerConnector.createServer was called with correct params
      expect(mockConnectorInstance.createServer).toHaveBeenCalledWith({
        name: 'testuser-server',
        server_type: 'cx22',
        image: 'ubuntu-22.04',
        location: 'nbg1',
        ssh_keys: ['default'],
      });

      // Verify polling was attempted (getServer called)
      expect(mockConnectorInstance.getServer).toHaveBeenCalledWith(12345);

      // Verify bootstrap was called with the server IP and SSH key
      expect(mockBootstrapInstance.bootstrapServer).toHaveBeenCalledWith(
        '95.216.100.50',
        'default',
      );
    });

    it('should handle provisioning with polling where server takes time to become running', async () => {
      const MockedHetznerConnector = HetznerConnector as jest.MockedClass<typeof HetznerConnector>;
      const MockedBootstrapService = BootstrapService as jest.MockedClass<typeof BootstrapService>;

      // Server returns 'initializing' twice before 'running'
      const mockConnectorInstance = {
        createServer: jest.fn().mockResolvedValue({
          id: 99999,
          name: 'slowuser-server',
          status: 'initializing',
          public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '::1' } },
          server_type: { name: 'cx22' },
        }),
        getServer: jest.fn()
          .mockResolvedValueOnce({
            id: 99999, name: 'slowuser-server', status: 'initializing',
            public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '::1' } },
            server_type: { name: 'cx22' },
          })
          .mockResolvedValueOnce({
            id: 99999, name: 'slowuser-server', status: 'initializing',
            public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '::1' } },
            server_type: { name: 'cx22' },
          })
          .mockResolvedValueOnce({
            id: 99999, name: 'slowuser-server', status: 'running',
            public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '::1' } },
            server_type: { name: 'cx22' },
          }),
        deleteServer: jest.fn(),
        powerAction: jest.fn(),
      };
      MockedHetznerConnector.mockImplementation(() => mockConnectorInstance as any);

      const mockBootstrapInstance = {
        bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
      };
      MockedBootstrapService.mockImplementation(() => mockBootstrapInstance as any);

      // DB mocks for approval flow
      mockQuery
        .mockResolvedValueOnce({
          rows: [{ id: 'user-slow', email: 'slowuser@test.com', status: 'pending_approval' }],
          rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 'ws-slow' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ slug: 'slowuser' }], rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-slow' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        .mockResolvedValue({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      const promise = approveUser('user-slow');

      // Advance through 3 polling intervals (10s each)
      await jest.advanceTimersByTimeAsync(35000);

      const result = await promise;

      expect(result.server.status).toBe('running');
      // Verify getServer was called multiple times (polling)
      expect(mockConnectorInstance.getServer).toHaveBeenCalledTimes(3);
      // Verify bootstrap was called after server reached running state
      expect(mockBootstrapInstance.bootstrapServer).toHaveBeenCalledWith('10.0.0.1', 'default');
    });
  });

  describe('SSH bootstrap execution (Req 10.1, 10.2, 10.3, 10.4, 10.5)', () => {
    it('should execute bootstrap flow: SSH connectivity → script upload → Docker verify → Traefik verify', async () => {
      // Test BootstrapService directly with a custom SSH executor to verify the flow
      // Unmock BootstrapService for this test
      jest.resetModules();

      // Import the actual BootstrapService class (not mocked)
      const { BootstrapService: RealBootstrapService } = jest.requireActual(
        '../../src/services/bootstrapService',
      ) as typeof import('../../src/services/bootstrapService');

      // Track all SSH commands executed
      const executedCommands: string[] = [];

      const mockSshExecutor = jest.fn().mockImplementation(
        (ipv4Address: string, sshKeyName: string, command: string, _timeoutMs: number) => {
          executedCommands.push(command);

          // Step 1: SSH connectivity check (echo connected)
          if (command === 'echo connected') {
            return Promise.resolve({ stdout: 'connected', stderr: '' });
          }

          // Step 2: Bootstrap script execution (base64-encoded script)
          if (command.includes('base64 -d | bash')) {
            return Promise.resolve({ stdout: 'BOOTSTRAP_COMPLETE', stderr: '' });
          }

          // Step 3: Docker daemon verification
          if (command.includes('docker info')) {
            return Promise.resolve({ stdout: '', stderr: '' });
          }

          // Step 4: Traefik verification
          if (command.includes('curl') || command.includes('ss -tlnp')) {
            return Promise.resolve({ stdout: '', stderr: '' });
          }

          return Promise.resolve({ stdout: '', stderr: '' });
        },
      );

      const bootstrapService = new RealBootstrapService(mockSshExecutor);
      const result = await bootstrapService.bootstrapServer('192.168.1.100', 'my-ssh-key');

      // Verify success
      expect(result.success).toBe(true);

      // Verify SSH connectivity was checked first
      expect(executedCommands[0]).toBe('echo connected');

      // Verify bootstrap script was uploaded and executed
      expect(executedCommands[1]).toContain('base64 -d | bash');

      // Verify Docker daemon verification was run
      expect(executedCommands[2]).toContain('docker info');

      // Verify Traefik verification was run
      expect(executedCommands[3]).toMatch(/curl|ss -tlnp/);

      // Verify the SSH executor was called with the correct IP and key
      expect(mockSshExecutor).toHaveBeenCalledWith(
        '192.168.1.100',
        'my-ssh-key',
        'echo connected',
        30000, // SSH_CONNECT_TIMEOUT_MS
      );
    });

    it('should retry SSH connectivity up to 3 times with 10s intervals', async () => {
      jest.useRealTimers(); // Use real timers for this test since sleep is internal

      const { BootstrapService: RealBootstrapService } = jest.requireActual(
        '../../src/services/bootstrapService',
      ) as typeof import('../../src/services/bootstrapService');

      let connectAttempts = 0;

      const mockSshExecutor = jest.fn().mockImplementation(
        (_ipv4: string, _key: string, command: string, _timeout: number) => {
          if (command === 'echo connected') {
            connectAttempts++;
            if (connectAttempts < 3) {
              return Promise.reject(new Error('Connection refused'));
            }
            return Promise.resolve({ stdout: 'connected', stderr: '' });
          }
          if (command.includes('base64 -d | bash')) {
            return Promise.resolve({ stdout: 'BOOTSTRAP_COMPLETE', stderr: '' });
          }
          return Promise.resolve({ stdout: '', stderr: '' });
        },
      );

      const bootstrapService = new RealBootstrapService(mockSshExecutor);

      // Override sleep with immediate resolution for test speed
      const originalSetTimeout = global.setTimeout;
      jest.spyOn(global, 'setTimeout').mockImplementation((fn: any) => {
        fn();
        return 0 as any;
      });

      const result = await bootstrapService.bootstrapServer('10.0.0.5', 'test-key');

      // Restore setTimeout
      (global.setTimeout as any).mockRestore();

      expect(result.success).toBe(true);
      expect(connectAttempts).toBe(3);
    });
  });

  describe('Error scenarios', () => {
    it('should store truncated output when bootstrap script fails (Req 10.7)', async () => {
      const MockedHetznerConnector = HetznerConnector as jest.MockedClass<typeof HetznerConnector>;
      const MockedBootstrapService = BootstrapService as jest.MockedClass<typeof BootstrapService>;

      const mockConnectorInstance = {
        createServer: jest.fn().mockResolvedValue({
          id: 55555,
          name: 'failuser-server',
          status: 'initializing',
          public_net: { ipv4: { ip: '10.0.0.99' }, ipv6: { ip: '::99' } },
          server_type: { name: 'cx22' },
        }),
        getServer: jest.fn().mockResolvedValue({
          id: 55555, name: 'failuser-server', status: 'running',
          public_net: { ipv4: { ip: '10.0.0.99' }, ipv6: { ip: '::99' } },
          server_type: { name: 'cx22' },
        }),
        deleteServer: jest.fn(),
        powerAction: jest.fn(),
      };
      MockedHetznerConnector.mockImplementation(() => mockConnectorInstance as any);

      // Bootstrap fails with long error output (should be truncated to 10,000 chars)
      const longErrorOutput = 'E'.repeat(15000);
      const mockBootstrapInstance = {
        bootstrapServer: jest.fn().mockResolvedValue({
          success: false,
          error: longErrorOutput,
        }),
      };
      MockedBootstrapService.mockImplementation(() => mockBootstrapInstance as any);

      // DB mocks
      mockQuery
        .mockResolvedValueOnce({
          rows: [{ id: 'user-fail', email: 'fail@test.com', status: 'pending_approval' }],
          rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 'ws-fail' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ slug: 'fail' }], rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-fail' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        .mockResolvedValue({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      const promise = approveUser('user-fail');

      // Attach error handler to prevent unhandled rejection
      let caughtError: Error | undefined;
      const errorCatcher = promise.catch((err) => { caughtError = err; });

      await jest.advanceTimersByTimeAsync(15000);
      await errorCatcher;

      // Verify the error was thrown
      expect(caughtError).toBeDefined();
      expect(caughtError!.message).toContain('Bootstrap failed');

      // Verify that the error update stored truncated output (max 10,000 chars)
      const errorUpdateCalls = mockQuery.mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes("status = 'error'"),
      );
      expect(errorUpdateCalls.length).toBeGreaterThan(0);

      // The stored error output should be truncated to 10,000 chars
      const storedError = errorUpdateCalls[0][1] as string[];
      expect(storedError[0].length).toBeLessThanOrEqual(10000);
    });

    it('should set status to error when Hetzner API fails during provisioning (Req 1.5)', async () => {
      const MockedHetznerConnector = HetznerConnector as jest.MockedClass<typeof HetznerConnector>;
      const MockedBootstrapService = BootstrapService as jest.MockedClass<typeof BootstrapService>;

      // Hetzner API createServer fails
      const mockConnectorInstance = {
        createServer: jest.fn().mockRejectedValue(new Error('Hetzner API: insufficient funds')),
        getServer: jest.fn(),
        deleteServer: jest.fn(),
        powerAction: jest.fn(),
      };
      MockedHetznerConnector.mockImplementation(() => mockConnectorInstance as any);

      const mockBootstrapInstance = {
        bootstrapServer: jest.fn(),
      };
      MockedBootstrapService.mockImplementation(() => mockBootstrapInstance as any);

      // DB mocks
      mockQuery
        .mockResolvedValueOnce({
          rows: [{ id: 'user-api-fail', email: 'apifail@test.com', status: 'pending_approval' }],
          rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ id: 'ws-api-fail' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0, command: 'SELECT', oid: 0, fields: [] })
        .mockResolvedValueOnce({
          rows: [{ slug: 'apifail' }], rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'server-api-fail' }], rowCount: 1, command: 'INSERT', oid: 0, fields: [],
        })
        // getServerById check returns non-error status so the error handler updates it
        .mockResolvedValueOnce({
          rows: [{ id: 'server-api-fail', status: 'provisioning' }],
          rowCount: 1, command: 'SELECT', oid: 0, fields: [],
        })
        .mockResolvedValue({ rows: [], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] });

      await expect(approveUser('user-api-fail')).rejects.toThrow('Hetzner API: insufficient funds');

      // Verify status was set to "error"
      const errorUpdateCalls = mockQuery.mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes("status = 'error'"),
      );
      expect(errorUpdateCalls.length).toBeGreaterThan(0);

      // Verify the error message was stored
      const errorArgs = errorUpdateCalls[0][1] as string[];
      expect(errorArgs[0]).toContain('insufficient funds');

      // Verify bootstrap was NOT called (server creation failed)
      expect(mockBootstrapInstance.bootstrapServer).not.toHaveBeenCalled();
    });
  });
});
