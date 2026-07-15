import Docker from 'dockerode';
import { env } from '../config/env';
import { OrchestratorError } from '../utils/errors';

/**
 * Docker Swarm Orchestrator Service
 *
 * Manages Docker Swarm services for app deployment and lifecycle operations.
 * Includes a circuit breaker pattern to prevent cascading failures when
 * the Docker daemon is unresponsive.
 */

// --- Types ---

export interface CreateServiceConfig {
  serviceName: string;
  image: string;
  memoryLimitMb: number;
  volumePath: string;
  containerVolumePath: string;
  traefikHost: string;
  envVars: Record<string, string>;
}

export interface ServiceStatus {
  state: 'running' | 'stopped' | 'error';
  memoryUsageMb: number;
}

export interface ServiceLogs {
  stdout: string;
  stderr: string;
}

// --- Circuit Breaker ---

export enum CircuitState {
  CLOSED = 'CLOSED',
  OPEN = 'OPEN',
  HALF_OPEN = 'HALF_OPEN',
}

interface CircuitBreakerState {
  state: CircuitState;
  failures: number[];
  openedAt: number | null;
}

const FAILURE_THRESHOLD = 3;
const FAILURE_WINDOW_MS = 60_000; // 60 seconds
const OPEN_DURATION_MS = 30_000; // 30 seconds

let circuitBreaker: CircuitBreakerState = {
  state: CircuitState.CLOSED,
  failures: [],
  openedAt: null,
};

let dockerInstance: Docker | null = null;

function getDocker(): Docker {
  if (!dockerInstance) {
    dockerInstance = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
  }
  return dockerInstance;
}

// --- Circuit Breaker Helpers ---

/**
 * Returns the current circuit breaker state (for testing/monitoring).
 */
export function getCircuitState(): CircuitState {
  return circuitBreaker.state;
}

/**
 * Resets the circuit breaker to CLOSED state (useful for testing).
 */
export function resetCircuitBreaker(): void {
  circuitBreaker = {
    state: CircuitState.CLOSED,
    failures: [],
    openedAt: null,
  };
}

/**
 * Checks if the circuit breaker allows a request to pass through.
 * Transitions from OPEN → HALF_OPEN if the timeout has elapsed.
 * Throws OrchestratorError if the circuit is OPEN and timeout hasn't elapsed.
 */
function checkCircuit(): void {
  const now = Date.now();

  if (circuitBreaker.state === CircuitState.OPEN) {
    const elapsed = now - (circuitBreaker.openedAt || 0);
    if (elapsed >= OPEN_DURATION_MS) {
      // Transition to HALF_OPEN: allow one probe request
      circuitBreaker.state = CircuitState.HALF_OPEN;
    } else {
      throw new OrchestratorError(
        'Circuit breaker is OPEN: orchestrator requests are temporarily rejected',
        { circuitState: CircuitState.OPEN, retriesAfterMs: OPEN_DURATION_MS - elapsed }
      );
    }
  }
  // CLOSED and HALF_OPEN allow the request to pass through
}

/**
 * Records a successful operation. Resets the circuit breaker to CLOSED.
 */
function recordSuccess(): void {
  circuitBreaker = {
    state: CircuitState.CLOSED,
    failures: [],
    openedAt: null,
  };
}

/**
 * Records a failure. If 3 failures occur within the 60s window, opens the circuit.
 */
function recordFailure(): void {
  const now = Date.now();

  // Prune failures outside the window
  circuitBreaker.failures = circuitBreaker.failures.filter(
    (ts) => now - ts < FAILURE_WINDOW_MS
  );

  circuitBreaker.failures.push(now);

  if (circuitBreaker.failures.length >= FAILURE_THRESHOLD) {
    circuitBreaker.state = CircuitState.OPEN;
    circuitBreaker.openedAt = now;
    circuitBreaker.failures = [];
  } else if (circuitBreaker.state === CircuitState.HALF_OPEN) {
    // Probe failed → back to OPEN
    circuitBreaker.state = CircuitState.OPEN;
    circuitBreaker.openedAt = now;
    circuitBreaker.failures = [];
  }
}

/**
 * Wraps an async Docker operation with circuit breaker logic.
 */
async function withCircuitBreaker<T>(operation: () => Promise<T>): Promise<T> {
  checkCircuit();

  try {
    const result = await operation();
    recordSuccess();
    return result;
  } catch (error) {
    // Only record failures for Docker/network-level errors, not application-level errors
    if (error instanceof OrchestratorError) {
      throw error;
    }
    recordFailure();
    const message = error instanceof Error ? error.message : 'Unknown orchestrator error';
    throw new OrchestratorError(message);
  }
}

// --- Service Operations ---

/**
 * Creates a Docker Swarm service with the specified configuration.
 * Applies memory limits, volume mounts, Traefik labels, env vars, and restart policy.
 */
export async function createService(config: CreateServiceConfig): Promise<string> {
  return withCircuitBreaker(async () => {
    const docker = getDocker();

    const labels: Record<string, string> = {
      'traefik.enable': 'true',
      [`traefik.http.routers.${config.serviceName}.rule`]: `Host(\`${config.traefikHost}\`)`,
      [`traefik.http.routers.${config.serviceName}.entrypoints`]: 'websecure',
      [`traefik.http.routers.${config.serviceName}.tls.certresolver`]: 'letsencrypt',
      [`traefik.http.services.${config.serviceName}.loadbalancer.server.port`]: '3000',
    };

    const envArray = Object.entries(config.envVars).map(
      ([key, value]) => `${key}=${value}`
    );

    const serviceSpec: Docker.CreateServiceOptions = {
      Name: config.serviceName,
      TaskTemplate: {
        ContainerSpec: {
          Image: config.image,
          Env: envArray,
          Mounts: [
            {
              Type: 'bind' as const,
              Source: config.volumePath,
              Target: config.containerVolumePath,
              ReadOnly: false,
            },
          ],
          Labels: labels,
        },
        Resources: {
          Limits: {
            MemoryBytes: config.memoryLimitMb * 1024 * 1024,
          },
        },
        RestartPolicy: {
          Condition: 'on-failure' as const,
          MaxAttempts: 3,
          Delay: 5_000_000_000, // 5 seconds in nanoseconds
        },
      },
      Mode: {
        Replicated: {
          Replicas: 1,
        },
      },
      Labels: labels,
      EndpointSpec: {
        Mode: 'vip' as const,
      },
    };

    const service = await docker.createService(serviceSpec as any);
    return service.id;
  });
}

/**
 * Removes a Docker Swarm service by ID.
 */
export async function removeService(serviceId: string): Promise<void> {
  return withCircuitBreaker(async () => {
    const docker = getDocker();
    const service = docker.getService(serviceId);
    await service.remove();
  });
}

/**
 * Scales a Docker Swarm service replicas.
 * 0 replicas = stopped, 1 replica = running.
 */
export async function scaleService(serviceId: string, replicas: number): Promise<void> {
  return withCircuitBreaker(async () => {
    const docker = getDocker();
    const service = docker.getService(serviceId);
    const inspection = await service.inspect();

    const spec = inspection.Spec;
    spec.Mode = spec.Mode || {};
    spec.Mode.Replicated = spec.Mode.Replicated || {};
    spec.Mode.Replicated.Replicas = replicas;

    await service.update({
      ...spec,
      version: parseInt(inspection.Version.Index, 10),
    } as any);
  });
}

/**
 * Returns the current status and memory usage of a Docker Swarm service.
 */
export async function getServiceStatus(serviceId: string): Promise<ServiceStatus> {
  return withCircuitBreaker(async () => {
    const docker = getDocker();
    const service = docker.getService(serviceId);
    const inspection = await service.inspect();

    // Determine replica count
    const replicas = inspection.Spec?.Mode?.Replicated?.Replicas ?? 0;

    if (replicas === 0) {
      return { state: 'stopped', memoryUsageMb: 0 };
    }

    // Get tasks to determine actual running state
    const tasks = await docker.listTasks({
      filters: { service: [serviceId], 'desired-state': ['running'] },
    });

    const runningTasks = tasks.filter(
      (t: any) => t.Status?.State === 'running'
    );

    if (runningTasks.length === 0) {
      // Service has replicas but no running tasks → error state
      const failedTasks = await docker.listTasks({
        filters: { service: [serviceId], 'desired-state': ['shutdown'] },
      });
      const hasFailure = failedTasks.some(
        (t: any) => t.Status?.State === 'failed' || t.Status?.State === 'rejected'
      );
      if (hasFailure) {
        return { state: 'error', memoryUsageMb: 0 };
      }
      // Still starting up or in pending state
      return { state: 'running', memoryUsageMb: 0 };
    }

    // Get memory usage from container stats
    let memoryUsageMb = 0;
    for (const task of runningTasks) {
      const containerId = task.Status?.ContainerStatus?.ContainerID;
      if (containerId) {
        try {
          const container = docker.getContainer(containerId);
          const stats = await container.stats({ stream: false });
          if (stats.memory_stats?.usage) {
            memoryUsageMb += stats.memory_stats.usage / (1024 * 1024);
          }
        } catch {
          // Skip containers that fail to return stats
        }
      }
    }

    return { state: 'running', memoryUsageMb: Math.round(memoryUsageMb) };
  });
}

/**
 * Fetches stdout/stderr logs from a Docker Swarm service.
 * Truncates to the specified number of lines and max bytes.
 */
export async function getServiceLogs(
  serviceId: string,
  lines: number = 200,
  maxBytes: number = 50 * 1024 // 50KB default
): Promise<ServiceLogs> {
  return withCircuitBreaker(async () => {
    const docker = getDocker();
    const service = docker.getService(serviceId);

    const logStream = await service.logs({
      stdout: true,
      stderr: true,
      tail: lines,
      follow: false,
      timestamps: false,
    });

    // Docker multiplexed stream: each frame has 8-byte header
    // [stream_type(1 byte), 0, 0, size(4 bytes big-endian), payload...]
    const buffer = Buffer.isBuffer(logStream)
      ? logStream
      : Buffer.from(logStream as any);

    let stdout = '';
    let stderr = '';
    let offset = 0;

    while (offset < buffer.length && (stdout.length + stderr.length) < maxBytes) {
      if (offset + 8 > buffer.length) break;

      const streamType = buffer[offset];
      const frameSize = buffer.readUInt32BE(offset + 4);
      offset += 8;

      if (offset + frameSize > buffer.length) break;

      const payload = buffer.slice(offset, offset + frameSize).toString('utf-8');
      offset += frameSize;

      if (streamType === 1) {
        stdout += payload;
      } else if (streamType === 2) {
        stderr += payload;
      }
    }

    // Enforce max bytes limit
    if (stdout.length > maxBytes) {
      stdout = stdout.slice(0, maxBytes);
    }
    if (stderr.length > maxBytes) {
      stderr = stderr.slice(0, maxBytes);
    }

    // Enforce max lines limit
    const trimLines = (text: string, max: number): string => {
      const allLines = text.split('\n');
      if (allLines.length > max) {
        return allLines.slice(allLines.length - max).join('\n');
      }
      return text;
    };

    stdout = trimLines(stdout, lines);
    stderr = trimLines(stderr, lines);

    return { stdout, stderr };
  });
}

// --- Test Helpers ---

/**
 * For testing: allow injecting a mock Docker instance.
 */
export function _setDockerInstance(docker: Docker | null): void {
  dockerInstance = docker;
}

/**
 * For testing: get the internal circuit breaker state.
 */
export function _getCircuitBreakerState(): CircuitBreakerState {
  return { ...circuitBreaker, failures: [...circuitBreaker.failures] };
}

/**
 * For testing: manually set the circuit breaker state.
 */
export function _setCircuitBreakerState(state: Partial<CircuitBreakerState>): void {
  circuitBreaker = { ...circuitBreaker, ...state };
  if (state.failures) {
    circuitBreaker.failures = [...state.failures];
  }
}
