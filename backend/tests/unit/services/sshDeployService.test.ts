import { SSHDeployService, generateAccessLink } from '../../../src/services/sshDeployService';
import { SshExecutor } from '../../../src/services/bootstrapService';
import { DeploymentTimeoutError } from '../../../src/utils/errors';
import { ServerRecord } from '../../../src/types/server';

jest.mock('../../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../../src/config/env', () => ({
  env: { HETZNER_SSH_KEY_NAME: 'default', DOMAIN: '' },
}));

const { query } = require('../../../src/config/database') as { query: jest.Mock };

describe('SSHDeployService', () => {
  let mockSshExecutor: jest.MockedFunction<SshExecutor>;

  const baseServerRecord: ServerRecord = {
    id: 'server-uuid-1',
    workspace_id: 'workspace-uuid-1',
    hetzner_server_id: 12345,
    server_name: 'test-workspace-server',
    ipv4_address: '203.0.113.10',
    ipv6_address: '2001:db8::1',
    server_type: 'cx22',
    status: 'running',
    location: 'nbg1',
    error_output: null,
    retry_count: 0,
    created_at: '2024-01-15T10:00:00Z',
    updated_at: '2024-01-15T10:00:00Z',
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockSshExecutor = jest.fn();
    query.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('120-second deployment timeout - Requirement 5.7', () => {
    it('should fail deployment when docker pull exceeds the 120s total budget', async () => {
      // Setup DB mocks: no duplicate, catalog found, workspace found
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate deployment
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        }) // App catalog entry
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] }); // Workspace slug

      // SSH executor: docker pull hangs beyond the allocated timeout (derived from 120s budget)
      mockSshExecutor.mockImplementation((_ip, _key, _command, timeoutMs) => {
        return new Promise((_resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('Command timed out'));
          }, timeoutMs);
          timer.unref?.();
        });
      });

      const service = new SSHDeployService(mockSshExecutor);

      // Capture the promise and its result
      let error: Error | undefined;
      const deployPromise = service.deploy('workspace-uuid-1', 'twenty', baseServerRecord)
        .catch((err) => { error = err; });

      // Advance time past 120 seconds (the pull timeout is capped at min(90s, remaining budget))
      await jest.advanceTimersByTimeAsync(130_000);
      await deployPromise;

      // Deployment should fail - the SSH executor throws a generic Error when it times out,
      // which is wrapped in DeploymentFailedError by the service
      expect(error).toBeDefined();
      expect(error!.message).toContain('failed');

      // Verify the SSH executor was called (docker pull attempted)
      expect(mockSshExecutor).toHaveBeenCalled();
      const firstCall = mockSshExecutor.mock.calls[0];
      expect(firstCall[2]).toContain('docker pull');
      // Verify the timeout passed to SSH executor is derived from the 120s budget
      expect(firstCall[3]).toBeLessThanOrEqual(120_000);
    });

    it('should fail deployment when docker run exceeds remaining budget after pull', async () => {
      // Setup DB mocks
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        })
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] });

      let pullResolved = false;

      // SSH executor: docker pull takes 100s (within budget), docker run times out
      mockSshExecutor.mockImplementation((_ip, _key, command, timeoutMs) => {
        if (command.includes('docker pull')) {
          return new Promise((resolve) => {
            const timer = setTimeout(() => {
              pullResolved = true;
              resolve({ stdout: 'Pull complete', stderr: '' });
            }, 100_000); // Takes 100s
            timer.unref?.();
          });
        }

        // docker run - hangs past remaining budget, SSH executor times out
        return new Promise((_resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('Command timed out'));
          }, timeoutMs);
          timer.unref?.();
        });
      });

      const service = new SSHDeployService(mockSshExecutor);

      let error: Error | undefined;
      const deployPromise = service.deploy('workspace-uuid-1', 'twenty', baseServerRecord)
        .catch((err) => { error = err; });

      // Advance past 100s for docker pull + remaining time for run timeout
      await jest.advanceTimersByTimeAsync(125_000);
      await deployPromise;

      expect(error).toBeDefined();
      expect(error!.message).toContain('failed');
      expect(pullResolved).toBe(true);
      // The docker run should have been called with a timeout <= 20s (remaining budget)
      const runCall = mockSshExecutor.mock.calls[1];
      expect(runCall[2]).toContain('docker run');
      expect(runCall[3]).toBeLessThanOrEqual(20_000);
    });

    it('should call cleanup (docker rm -f) when deployment times out after container creation', async () => {
      // Setup DB mocks
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        })
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] });

      // SSH executor: docker pull takes 110s, docker run succeeds in 15s,
      // but total time (125s) exceeds the 120s budget. The service checks
      // elapsed time after docker run and throws DeploymentTimeoutError.
      let commandsRun: string[] = [];

      mockSshExecutor.mockImplementation((_ip, _key, command, _timeoutMs) => {
        commandsRun.push(command);

        if (command.includes('docker pull')) {
          return new Promise((resolve) => {
            const timer = setTimeout(() => {
              resolve({ stdout: 'Pull complete', stderr: '' });
            }, 110_000); // Takes 110s - leaves barely any budget
            timer.unref?.();
          });
        }

        if (command.includes('docker run')) {
          return new Promise((resolve) => {
            const timer = setTimeout(() => {
              resolve({ stdout: 'container-id-abc', stderr: '' });
            }, 15_000); // Takes 15s - total exceeds 120s
            timer.unref?.();
          });
        }

        // Cleanup command (docker rm -f)
        if (command.includes('docker rm -f')) {
          return Promise.resolve({ stdout: 'removed', stderr: '' });
        }

        return Promise.resolve({ stdout: '', stderr: '' });
      });

      const service = new SSHDeployService(mockSshExecutor);

      let error: Error | undefined;
      const deployPromise = service.deploy('workspace-uuid-1', 'twenty', baseServerRecord)
        .catch((err) => { error = err; });

      // Advance past 110s for pull + 15s for run (total = 125s, exceeds 120s)
      await jest.advanceTimersByTimeAsync(130_000);
      await deployPromise;

      expect(error).toBeInstanceOf(DeploymentTimeoutError);

      // Verify cleanup was attempted with docker rm -f
      const cleanupCalls = commandsRun.filter(cmd => cmd.includes('docker rm -f'));
      expect(cleanupCalls.length).toBe(1);
      expect(cleanupCalls[0]).toContain('docker rm -f twenty-test-workspace');
    });

    it('should succeed if deployment completes within 120 seconds', async () => {
      // Setup DB mocks
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        })
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'instance-uuid-1', deployed_at: new Date('2024-01-15T10:00:00Z') }],
        }); // INSERT app_instance

      // SSH executor: both commands complete quickly
      mockSshExecutor.mockImplementation((_ip, _key, command, _timeoutMs) => {
        if (command.includes('docker pull')) {
          return Promise.resolve({ stdout: 'Pull complete', stderr: '' });
        }
        if (command.includes('docker run')) {
          return Promise.resolve({ stdout: 'container-id', stderr: '' });
        }
        return Promise.resolve({ stdout: '', stderr: '' });
      });

      const service = new SSHDeployService(mockSshExecutor);
      const result = await service.deploy('workspace-uuid-1', 'twenty', baseServerRecord);

      expect(result.appInstanceId).toBe('instance-uuid-1');
      expect(result.status).toBe('running');
      expect(result.accessLink).toContain('203.0.113.10');
    });
  });

  describe('DNS failure fallback to IP-based link - Requirement 6.5', () => {
    it('should generate IP-based access link when domain is undefined', () => {
      const link = generateAccessLink(
        'twenty',
        'test-workspace',
        undefined,
        '203.0.113.10',
        3000,
      );
      expect(link).toBe('http://203.0.113.10:3000');
    });

    it('should generate IP-based access link when domain is empty string', () => {
      const link = generateAccessLink(
        'chatwoot',
        'my-workspace',
        '',
        '198.51.100.5',
        8080,
      );
      expect(link).toBe('http://198.51.100.5:8080');
    });

    it('should use domain-based link when domain is configured', () => {
      const link = generateAccessLink(
        'twenty',
        'test-workspace',
        'platform.example.com',
        '203.0.113.10',
        3000,
      );
      expect(link).toBe('https://twenty-test-workspace.platform.example.com');
    });

    it('should fallback to IP-based link in deploy() when no domain is configured', async () => {
      // Setup DB mocks
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        })
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'instance-uuid-2', deployed_at: new Date('2024-01-15T10:00:00Z') }],
        }); // INSERT app_instance

      mockSshExecutor.mockImplementation((_ip, _key, _command, _timeoutMs) => {
        return Promise.resolve({ stdout: 'ok', stderr: '' });
      });

      const service = new SSHDeployService(mockSshExecutor);
      // domain not passed (undefined), env.DOMAIN is '' (empty from mock)
      const result = await service.deploy('workspace-uuid-1', 'twenty', baseServerRecord);

      // Should use IP:port format since no domain is configured
      expect(result.accessLink).toBe('http://203.0.113.10:3000');
    });

    it('should use domain-based link in deploy() when domain is explicitly provided', async () => {
      // Setup DB mocks
      query
        .mockResolvedValueOnce({ rows: [] }) // No duplicate
        .mockResolvedValueOnce({
          rows: [{ app_name: 'twenty', docker_image: 'twentycrm/twenty', image_tag: 'latest', memory_mb: 512, required_ports: { http: 3000 } }],
        })
        .mockResolvedValueOnce({ rows: [{ slug: 'test-workspace' }] })
        .mockResolvedValueOnce({
          rows: [{ id: 'instance-uuid-3', deployed_at: new Date('2024-01-15T10:00:00Z') }],
        }); // INSERT app_instance

      mockSshExecutor.mockImplementation((_ip, _key, _command, _timeoutMs) => {
        return Promise.resolve({ stdout: 'ok', stderr: '' });
      });

      const service = new SSHDeployService(mockSshExecutor);
      const result = await service.deploy('workspace-uuid-1', 'twenty', baseServerRecord, 'shoal.dev');

      expect(result.accessLink).toBe('https://twenty-test-workspace.shoal.dev');
    });
  });
});
