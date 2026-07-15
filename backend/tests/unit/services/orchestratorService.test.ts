import {
  createService,
  removeService,
  scaleService,
  getServiceStatus,
  getServiceLogs,
  getCircuitState,
  resetCircuitBreaker,
  CircuitState,
  _setDockerInstance,
  _setCircuitBreakerState,
  CreateServiceConfig,
} from '../../../src/services/orchestratorService';
import { OrchestratorError } from '../../../src/utils/errors';

// --- Mock Docker ---

function createMockDocker(overrides: any = {}) {
  const mockService = {
    id: 'svc-123',
    inspect: jest.fn().mockResolvedValue({
      Spec: {
        Mode: { Replicated: { Replicas: 1 } },
        TaskTemplate: {},
        Name: 'test-service',
      },
      Version: { Index: '1' },
    }),
    remove: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    logs: jest.fn().mockResolvedValue(Buffer.alloc(0)),
  };

  const mockContainer = {
    stats: jest.fn().mockResolvedValue({
      memory_stats: { usage: 512 * 1024 * 1024 }, // 512MB
    }),
  };

  const docker = {
    createService: jest.fn().mockResolvedValue({ id: 'svc-123' }),
    getService: jest.fn().mockReturnValue(mockService),
    getContainer: jest.fn().mockReturnValue(mockContainer),
    listTasks: jest.fn().mockResolvedValue([]),
    ...overrides,
  };

  return { docker, mockService, mockContainer };
}

const defaultConfig: CreateServiceConfig = {
  serviceName: 'twenty-myworkspace',
  image: 'twentycrm/twenty:latest',
  memoryLimitMb: 1024,
  volumePath: '/var/lib/shoal/volumes/ws-123/twenty',
  containerVolumePath: '/app/data',
  traefikHost: 'twenty-myworkspace.shoalai.cloud',
  envVars: {
    DATABASE_URL: 'postgres://user:pass@db:5432/shoal',
    PG_SCHEMA: 'ws_myworkspace',
  },
};

describe('OrchestratorService', () => {
  beforeEach(() => {
    resetCircuitBreaker();
  });

  afterEach(() => {
    _setDockerInstance(null);
  });

  describe('createService', () => {
    it('should create a Docker Swarm service with correct configuration', async () => {
      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      const serviceId = await createService(defaultConfig);

      expect(serviceId).toBe('svc-123');
      expect(docker.createService).toHaveBeenCalledTimes(1);

      const createCall = docker.createService.mock.calls[0][0];
      expect(createCall.Name).toBe('twenty-myworkspace');
      expect(createCall.TaskTemplate.ContainerSpec.Image).toBe('twentycrm/twenty:latest');
      expect(createCall.TaskTemplate.Resources.Limits.MemoryBytes).toBe(1024 * 1024 * 1024);
      expect(createCall.TaskTemplate.ContainerSpec.Env).toContain(
        'DATABASE_URL=postgres://user:pass@db:5432/shoal'
      );
      expect(createCall.TaskTemplate.ContainerSpec.Env).toContain('PG_SCHEMA=ws_myworkspace');
    });

    it('should configure volume mount correctly', async () => {
      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      await createService(defaultConfig);

      const createCall = docker.createService.mock.calls[0][0];
      const mount = createCall.TaskTemplate.ContainerSpec.Mounts[0];
      expect(mount.Type).toBe('bind');
      expect(mount.Source).toBe('/var/lib/shoal/volumes/ws-123/twenty');
      expect(mount.Target).toBe('/app/data');
      expect(mount.ReadOnly).toBe(false);
    });

    it('should configure Traefik labels for subdomain routing', async () => {
      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      await createService(defaultConfig);

      const createCall = docker.createService.mock.calls[0][0];
      const labels = createCall.Labels;
      expect(labels['traefik.enable']).toBe('true');
      expect(labels[`traefik.http.routers.twenty-myworkspace.rule`]).toBe(
        'Host(`twenty-myworkspace.shoalai.cloud`)'
      );
      expect(labels[`traefik.http.routers.twenty-myworkspace.entrypoints`]).toBe('websecure');
      expect(labels[`traefik.http.routers.twenty-myworkspace.tls.certresolver`]).toBe('letsencrypt');
    });

    it('should configure restart policy with on-failure condition', async () => {
      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      await createService(defaultConfig);

      const createCall = docker.createService.mock.calls[0][0];
      const restartPolicy = createCall.TaskTemplate.RestartPolicy;
      expect(restartPolicy.Condition).toBe('on-failure');
      expect(restartPolicy.MaxAttempts).toBe(3);
    });

    it('should throw OrchestratorError when Docker fails', async () => {
      const { docker } = createMockDocker({
        createService: jest.fn().mockRejectedValue(new Error('Docker daemon unavailable')),
      });
      _setDockerInstance(docker as any);

      try {
        await createService(defaultConfig);
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toBe('Docker daemon unavailable');
      }
    });
  });

  describe('removeService', () => {
    it('should remove a Docker Swarm service by ID', async () => {
      const { docker, mockService } = createMockDocker();
      _setDockerInstance(docker as any);

      await removeService('svc-123');

      expect(docker.getService).toHaveBeenCalledWith('svc-123');
      expect(mockService.remove).toHaveBeenCalledTimes(1);
    });

    it('should throw OrchestratorError when removal fails', async () => {
      const mockService = {
        remove: jest.fn().mockRejectedValue(new Error('Service not found')),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      try {
        await removeService('svc-nonexistent');
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toBe('Service not found');
      }
    });
  });

  describe('scaleService', () => {
    it('should scale service to 0 replicas (stop)', async () => {
      const { docker, mockService } = createMockDocker();
      _setDockerInstance(docker as any);

      await scaleService('svc-123', 0);

      expect(mockService.inspect).toHaveBeenCalled();
      expect(mockService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          Mode: { Replicated: { Replicas: 0 } },
        })
      );
    });

    it('should scale service to 1 replica (start)', async () => {
      const mockService = {
        inspect: jest.fn().mockResolvedValue({
          Spec: {
            Mode: { Replicated: { Replicas: 0 } },
            TaskTemplate: {},
            Name: 'test-service',
          },
          Version: { Index: '2' },
        }),
        update: jest.fn().mockResolvedValue(undefined),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      await scaleService('svc-123', 1);

      expect(mockService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          Mode: { Replicated: { Replicas: 1 } },
        })
      );
    });

    it('should throw OrchestratorError when scale fails', async () => {
      const mockService = {
        inspect: jest.fn().mockRejectedValue(new Error('Service inspect failed')),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      try {
        await scaleService('svc-123', 0);
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toBe('Service inspect failed');
      }
    });
  });

  describe('getServiceStatus', () => {
    it('should return "stopped" state when replicas is 0', async () => {
      const mockService = {
        inspect: jest.fn().mockResolvedValue({
          Spec: { Mode: { Replicated: { Replicas: 0 } } },
          Version: { Index: '1' },
        }),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      const status = await getServiceStatus('svc-123');

      expect(status.state).toBe('stopped');
      expect(status.memoryUsageMb).toBe(0);
    });

    it('should return "running" state with memory usage when tasks are running', async () => {
      const mockService = {
        inspect: jest.fn().mockResolvedValue({
          Spec: { Mode: { Replicated: { Replicas: 1 } } },
          Version: { Index: '1' },
        }),
      };
      const mockContainer = {
        stats: jest.fn().mockResolvedValue({
          memory_stats: { usage: 256 * 1024 * 1024 }, // 256MB
        }),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
        listTasks: jest.fn().mockResolvedValue([
          {
            Status: {
              State: 'running',
              ContainerStatus: { ContainerID: 'container-abc' },
            },
          },
        ]),
        getContainer: jest.fn().mockReturnValue(mockContainer),
      });
      _setDockerInstance(docker as any);

      const status = await getServiceStatus('svc-123');

      expect(status.state).toBe('running');
      expect(status.memoryUsageMb).toBe(256);
    });

    it('should return "error" state when tasks have failed', async () => {
      const mockService = {
        inspect: jest.fn().mockResolvedValue({
          Spec: { Mode: { Replicated: { Replicas: 1 } } },
          Version: { Index: '1' },
        }),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
        listTasks: jest.fn()
          .mockResolvedValueOnce([]) // No running tasks
          .mockResolvedValueOnce([{ Status: { State: 'failed' } }]), // Failed tasks
      });
      _setDockerInstance(docker as any);

      const status = await getServiceStatus('svc-123');

      expect(status.state).toBe('error');
      expect(status.memoryUsageMb).toBe(0);
    });

    it('should throw OrchestratorError when service inspect fails', async () => {
      const mockService = {
        inspect: jest.fn().mockRejectedValue(new Error('No such service')),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      try {
        await getServiceStatus('svc-nonexistent');
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toBe('No such service');
      }
    });
  });

  describe('getServiceLogs', () => {
    it('should return parsed stdout and stderr from multiplexed stream', async () => {
      // Create a multiplexed Docker log stream
      const stdoutMsg = 'Hello from stdout\n';
      const stderrMsg = 'Error from stderr\n';

      const stdoutFrame = createLogFrame(1, stdoutMsg);
      const stderrFrame = createLogFrame(2, stderrMsg);
      const logBuffer = Buffer.concat([stdoutFrame, stderrFrame]);

      const mockService = {
        inspect: jest.fn(),
        logs: jest.fn().mockResolvedValue(logBuffer),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      const logs = await getServiceLogs('svc-123', 200, 50 * 1024);

      expect(logs.stdout).toBe('Hello from stdout\n');
      expect(logs.stderr).toBe('Error from stderr\n');
    });

    it('should truncate logs to maxBytes', async () => {
      const longMessage = 'x'.repeat(100);
      const frame = createLogFrame(1, longMessage);
      const logBuffer = Buffer.concat([frame, frame, frame]); // 300 bytes of payload

      const mockService = {
        logs: jest.fn().mockResolvedValue(logBuffer),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      const logs = await getServiceLogs('svc-123', 200, 150);

      expect(logs.stdout.length).toBeLessThanOrEqual(150);
    });

    it('should truncate logs to max lines', async () => {
      const lines = Array.from({ length: 300 }, (_, i) => `Line ${i}`).join('\n');
      const frame = createLogFrame(1, lines);

      const mockService = {
        logs: jest.fn().mockResolvedValue(frame),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      const logs = await getServiceLogs('svc-123', 50);

      const lineCount = logs.stdout.split('\n').length;
      expect(lineCount).toBeLessThanOrEqual(50);
    });

    it('should handle empty log buffer', async () => {
      const mockService = {
        logs: jest.fn().mockResolvedValue(Buffer.alloc(0)),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      const logs = await getServiceLogs('svc-123');

      expect(logs.stdout).toBe('');
      expect(logs.stderr).toBe('');
    });

    it('should throw OrchestratorError when logs fetch fails', async () => {
      const mockService = {
        logs: jest.fn().mockRejectedValue(new Error('Service not found')),
      };
      const { docker } = createMockDocker({
        getService: jest.fn().mockReturnValue(mockService),
      });
      _setDockerInstance(docker as any);

      try {
        await getServiceLogs('svc-nonexistent');
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toBe('Service not found');
      }
    });
  });

  describe('Circuit Breaker', () => {
    it('should start in CLOSED state', () => {
      expect(getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should remain CLOSED after fewer than 3 failures within 60s', async () => {
      const { docker } = createMockDocker({
        createService: jest.fn()
          .mockRejectedValueOnce(new Error('fail 1'))
          .mockRejectedValueOnce(new Error('fail 2'))
          .mockResolvedValueOnce({ id: 'svc-ok' }),
      });
      _setDockerInstance(docker as any);

      try { await createService(defaultConfig); } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }
      try { await createService(defaultConfig); } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }

      // Still CLOSED since only 2 failures
      expect(getCircuitState()).toBe(CircuitState.CLOSED);

      // Third call should succeed since circuit is still closed
      const result = await createService(defaultConfig);
      expect(result).toBe('svc-ok');
      expect(getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should transition to OPEN after 3 consecutive failures within 60s', async () => {
      const { docker } = createMockDocker({
        createService: jest.fn().mockRejectedValue(new Error('Docker unavailable')),
      });
      _setDockerInstance(docker as any);

      try { await createService(defaultConfig); } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }
      try { await createService(defaultConfig); } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }
      try { await createService(defaultConfig); } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }

      expect(getCircuitState()).toBe(CircuitState.OPEN);
    });

    it('should reject requests immediately when circuit is OPEN', async () => {
      _setCircuitBreakerState({
        state: CircuitState.OPEN,
        failures: [],
        openedAt: Date.now(),
      });

      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      try {
        await createService(defaultConfig);
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
        expect(err.message).toContain('Circuit breaker is OPEN');
      }

      // Docker should NOT have been called
      expect(docker.createService).not.toHaveBeenCalled();
    });

    it('should transition from OPEN to HALF_OPEN after 30s timeout', async () => {
      const thirtyOneSecondsAgo = Date.now() - 31_000;
      _setCircuitBreakerState({
        state: CircuitState.OPEN,
        failures: [],
        openedAt: thirtyOneSecondsAgo,
      });

      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      // This call should be allowed (HALF_OPEN probe)
      const result = await createService(defaultConfig);
      expect(result).toBe('svc-123');

      // After success, circuit should be back to CLOSED
      expect(getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should return to OPEN if probe request fails in HALF_OPEN state', async () => {
      const thirtyOneSecondsAgo = Date.now() - 31_000;
      _setCircuitBreakerState({
        state: CircuitState.OPEN,
        failures: [],
        openedAt: thirtyOneSecondsAgo,
      });

      const { docker } = createMockDocker({
        createService: jest.fn().mockRejectedValue(new Error('Still failing')),
      });
      _setDockerInstance(docker as any);

      try {
        await createService(defaultConfig);
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }

      expect(getCircuitState()).toBe(CircuitState.OPEN);
    });

    it('should reset to CLOSED after a successful request', async () => {
      // Cause 2 failures first
      const failDocker = createMockDocker({
        createService: jest.fn().mockRejectedValue(new Error('fail')),
      });
      _setDockerInstance(failDocker.docker as any);

      await expect(createService(defaultConfig)).rejects.toThrow();
      await expect(createService(defaultConfig)).rejects.toThrow();

      // Now succeed
      const successDocker = createMockDocker();
      _setDockerInstance(successDocker.docker as any);

      await createService(defaultConfig);
      expect(getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should not count old failures outside the 60s window', async () => {
      // Set failures from 61 seconds ago
      const oldTimestamp = Date.now() - 61_000;
      _setCircuitBreakerState({
        state: CircuitState.CLOSED,
        failures: [oldTimestamp, oldTimestamp],
        openedAt: null,
      });

      const { docker } = createMockDocker({
        createService: jest.fn().mockRejectedValue(new Error('fail')),
      });
      _setDockerInstance(docker as any);

      // Only 1 recent failure, old ones should be pruned
      try {
        await createService(defaultConfig);
        fail('Expected to throw');
      } catch (err: any) {
        expect(err.code).toBe('ORCHESTRATOR_ERROR');
      }

      // Should still be CLOSED since old failures are pruned
      expect(getCircuitState()).toBe(CircuitState.CLOSED);
    });

    it('should apply circuit breaker to all service methods', async () => {
      _setCircuitBreakerState({
        state: CircuitState.OPEN,
        failures: [],
        openedAt: Date.now(),
      });

      const { docker } = createMockDocker();
      _setDockerInstance(docker as any);

      const expectCircuitOpen = async (fn: () => Promise<any>) => {
        try {
          await fn();
          fail('Expected to throw');
        } catch (err: any) {
          expect(err.code).toBe('ORCHESTRATOR_ERROR');
          expect(err.message).toContain('Circuit breaker is OPEN');
        }
      };

      await expectCircuitOpen(() => createService(defaultConfig));
      await expectCircuitOpen(() => removeService('svc-123'));
      await expectCircuitOpen(() => scaleService('svc-123', 0));
      await expectCircuitOpen(() => getServiceStatus('svc-123'));
      await expectCircuitOpen(() => getServiceLogs('svc-123'));
    });
  });
});

// --- Helper Functions ---

/**
 * Creates a Docker multiplexed log frame.
 * Format: [stream_type(1 byte), 0, 0, 0, size(4 bytes big-endian), payload...]
 */
function createLogFrame(streamType: number, message: string): Buffer {
  const payload = Buffer.from(message, 'utf-8');
  const header = Buffer.alloc(8);
  header[0] = streamType;
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}
