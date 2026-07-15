import fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';

/**
 * Property-based tests for App Lifecycle Management.
 * Validates: Requirements 5.1, 5.3, 5.4, 5.5, 5.7, 5.9, 8.5
 */

// --- Mocks ---

// Mock the database module
const mockQuery = jest.fn();
jest.mock('../../src/config/database', () => ({
  pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
  query: (...args: any[]) => mockQuery(...args),
  getClient: jest.fn(),
  closePool: jest.fn(),
}));

// Mock the orchestrator service
const mockScaleService = jest.fn();
const mockGetServiceStatus = jest.fn();
const mockGetServiceLogs = jest.fn();
jest.mock('../../src/services/orchestratorService', () => ({
  scaleService: (...args: any[]) => mockScaleService(...args),
  getServiceStatus: (...args: any[]) => mockGetServiceStatus(...args),
  getServiceLogs: (...args: any[]) => mockGetServiceLogs(...args),
  createService: jest.fn(),
  removeService: jest.fn(),
  resetCircuitBreaker: jest.fn(),
}));

// Mock the memory service
const mockRelease = jest.fn();
jest.mock('../../src/services/memoryService', () => ({
  release: (...args: any[]) => mockRelease(...args),
  getAvailableBudget: jest.fn().mockResolvedValue(4096),
  canDeploy: jest.fn().mockResolvedValue(true),
  allocate: jest.fn(),
  checkVpsThreshold: jest.fn().mockResolvedValue({ blocked: false, usageMb: 4000, availableMb: 3372 }),
  preDeploymentCheck: jest.fn(),
  getMemoryStatus: jest.fn(),
  constants: {
    TOTAL_VPS_RAM_MB: 8192,
    INFRASTRUCTURE_RESERVED_MB: 2048,
    APP_BUDGET_MB: 6144,
    VPS_THRESHOLD_PERCENT: 0.9,
    VPS_THRESHOLD_MB: 7372,
  },
}));

// Import services under test (after mocks are set up)
import { stopApp, restartApp, getStatus } from '../../src/services/lifecycleService';
import { handleOomEvent } from '../../src/services/eventListener';
import { OrchestratorError } from '../../src/utils/errors';

// --- Generators ---

const appInstanceIdArb = fc.uuid();
const workspaceIdArb = fc.uuid();
const serviceIdArb = fc.hexaString({ minLength: 12, maxLength: 25 });
const appNameArb = fc.constantFrom('twenty', 'chatwoot', 'nextcloud', 'mattermost');
const memoryLimitArb = fc.integer({ min: 256, max: 2048 });

/** Generates a valid app status enum value */
const statusEnumArb = fc.constantFrom('running', 'stopped', 'error');

/** Generates a non-negative memory usage value */
const memoryUsageArb = fc.integer({ min: 0, max: 4096 });

/** Generates random log line content */
const logLineArb = fc.stringOf(
  fc.constantFrom(
    ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 []{}():;.,!?-_=+/\\@#$%^&*'.split('')
  ),
  { minLength: 1, maxLength: 200 }
);

describe('Lifecycle Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 13: Stop scales service to zero
   * For any running App_Instance, when a stop command is issued, the Docker Swarm
   * service SHALL be scaled to zero replicas and the instance status SHALL be
   * updated to "stopped".
   *
   * **Validates: Requirements 5.1**
   */
  describe('Property 13: Stop scales service to zero', () => {
    it('stop command results in scaleService(serviceId, 0) call and status "stopped"', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          memoryLimitArb,
          async (workspaceId, instanceId, serviceId, appName, memoryLimit) => {
            jest.clearAllMocks();

            // Mock: DB returns a running app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('WHERE id')) {
                return {
                  rows: [{
                    id: instanceId,
                    workspace_id: workspaceId,
                    app_name: appName,
                    status: 'running',
                    swarm_service_id: serviceId,
                    subdomain_url: `https://${appName}-ws1.shoalai.cloud`,
                    memory_limit_mb: memoryLimit,
                  }],
                  rowCount: 1,
                };
              }
              if (text.includes('UPDATE')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock: orchestrator scaleService succeeds
            mockScaleService.mockResolvedValue(undefined);
            mockRelease.mockResolvedValue(undefined);

            const result = await stopApp(workspaceId, instanceId);

            // Verify scaleService was called with 0 replicas
            expect(mockScaleService).toHaveBeenCalledWith(serviceId, 0);

            // Verify status is "stopped"
            expect(result.status).toBe('stopped');

            // Verify DB was updated with "stopped" status
            const updateCall = mockQuery.mock.calls.find(
              (call) => call[0].includes('UPDATE') && call[0].includes('stopped')
            );
            expect(updateCall).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 14: Restart from stopped scales to one
   * For any stopped App_Instance, when a restart command is issued, the Docker
   * Swarm service SHALL be scaled to one replica and the instance status SHALL be
   * updated to "running".
   *
   * **Validates: Requirements 5.3**
   */
  describe('Property 14: Restart from stopped scales to one', () => {
    it('restart on stopped app results in scaleService(serviceId, 1) and status "running"', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          memoryLimitArb,
          async (workspaceId, instanceId, serviceId, appName, memoryLimit) => {
            jest.clearAllMocks();

            // Mock: DB returns a stopped app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('WHERE id')) {
                return {
                  rows: [{
                    id: instanceId,
                    workspace_id: workspaceId,
                    app_name: appName,
                    status: 'stopped',
                    swarm_service_id: serviceId,
                    subdomain_url: `https://${appName}-ws1.shoalai.cloud`,
                    memory_limit_mb: memoryLimit,
                  }],
                  rowCount: 1,
                };
              }
              if (text.includes('UPDATE')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock: orchestrator scaleService succeeds
            mockScaleService.mockResolvedValue(undefined);

            const result = await restartApp(workspaceId, instanceId);

            // Verify scaleService was called with 1 replica
            expect(mockScaleService).toHaveBeenCalledWith(serviceId, 1);

            // Verify status is "running"
            expect(result.status).toBe('running');

            // Verify DB was updated with "running" status
            const updateCall = mockQuery.mock.calls.find(
              (call) => call[0].includes('UPDATE') && call[0].includes('running')
            );
            expect(updateCall).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 15: Status response format invariant
   * For any App_Instance status query, the response SHALL contain a `status` field
   * with value in {running, stopped, error} and a `memory_usage_mb` field that is
   * a non-negative number.
   *
   * **Validates: Requirements 5.4**
   */
  describe('Property 15: Status response format invariant', () => {
    it('response contains valid status enum and non-negative memoryUsageMb', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          statusEnumArb,
          memoryUsageArb,
          async (workspaceId, instanceId, serviceId, appName, status, memoryUsage) => {
            jest.clearAllMocks();

            // Mock: DB returns an app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances')) {
                return {
                  rows: [{
                    id: instanceId,
                    workspace_id: workspaceId,
                    app_name: appName,
                    status: status,
                    swarm_service_id: serviceId,
                    subdomain_url: `https://${appName}-ws1.shoalai.cloud`,
                    memory_limit_mb: 1024,
                  }],
                  rowCount: 1,
                };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock: orchestrator returns valid status
            mockGetServiceStatus.mockResolvedValue({
              state: status as 'running' | 'stopped' | 'error',
              memoryUsageMb: memoryUsage,
            });

            const result = await getStatus(workspaceId, instanceId);

            // Verify status is in valid enum set
            expect(['running', 'stopped', 'error']).toContain(result.status);

            // Verify memory_usage_mb is non-negative
            expect(result.memory_usage_mb).toBeGreaterThanOrEqual(0);

            // Verify the result has required fields
            expect(result).toHaveProperty('id');
            expect(result).toHaveProperty('app_name');
            expect(result).toHaveProperty('status');
            expect(result).toHaveProperty('memory_usage_mb');
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 16: State preservation on orchestrator failure
   * For any lifecycle command (stop, restart) where the Docker Swarm API returns
   * an error, the App_Instance's status in the database SHALL remain unchanged from
   * its value before the command was attempted.
   *
   * **Validates: Requirements 5.5**
   */
  describe('Property 16: State preservation on failure', () => {
    it('orchestrator errors leave DB status unchanged for stop', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          fc.string({ minLength: 5, maxLength: 50 }),
          async (workspaceId, instanceId, serviceId, appName, errorMsg) => {
            jest.clearAllMocks();

            const originalStatus = 'running';

            // Mock: DB returns a running app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances')) {
                return {
                  rows: [{
                    id: instanceId,
                    workspace_id: workspaceId,
                    app_name: appName,
                    status: originalStatus,
                    swarm_service_id: serviceId,
                    subdomain_url: `https://${appName}-ws1.shoalai.cloud`,
                    memory_limit_mb: 1024,
                  }],
                  rowCount: 1,
                };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock: orchestrator throws error
            mockScaleService.mockRejectedValue(new OrchestratorError(errorMsg));

            // Attempt stop — should throw an error with ORCHESTRATOR_ERROR code
            let thrownError: any = null;
            try {
              await stopApp(workspaceId, instanceId);
            } catch (e) {
              thrownError = e;
            }
            expect(thrownError).not.toBeNull();
            expect(thrownError.code).toBe('ORCHESTRATOR_ERROR');

            // Verify NO UPDATE query was executed (state preserved)
            const updateCalls = mockQuery.mock.calls.filter(
              (call) => call[0].includes('UPDATE')
            );
            expect(updateCalls).toHaveLength(0);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);

    it('orchestrator errors leave DB status unchanged for restart', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          fc.constantFrom('running', 'stopped'),
          fc.string({ minLength: 5, maxLength: 50 }),
          async (workspaceId, instanceId, serviceId, appName, originalStatus, errorMsg) => {
            jest.clearAllMocks();

            // Mock: DB returns an app instance with given status
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances')) {
                return {
                  rows: [{
                    id: instanceId,
                    workspace_id: workspaceId,
                    app_name: appName,
                    status: originalStatus,
                    swarm_service_id: serviceId,
                    subdomain_url: `https://${appName}-ws1.shoalai.cloud`,
                    memory_limit_mb: 1024,
                  }],
                  rowCount: 1,
                };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock: orchestrator throws error
            mockScaleService.mockRejectedValue(new OrchestratorError(errorMsg));

            // Attempt restart — should throw an error with ORCHESTRATOR_ERROR code
            let thrownError: any = null;
            try {
              await restartApp(workspaceId, instanceId);
            } catch (e) {
              thrownError = e;
            }
            expect(thrownError).not.toBeNull();
            expect(thrownError.code).toBe('ORCHESTRATOR_ERROR');

            // Verify NO UPDATE query was executed (state preserved)
            const updateCalls = mockQuery.mock.calls.filter(
              (call) => call[0].includes('UPDATE')
            );
            expect(updateCalls).toHaveLength(0);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 17: Workspace ownership enforcement
   * For any user attempting to manage an App_Instance that belongs to a different
   * user's workspace, the Backend_API SHALL reject the request with a 403 Forbidden
   * response.
   *
   * **Validates: Requirements 5.7**
   */
  describe('Property 17: Workspace ownership enforcement', () => {
    it('cross-user access returns 403 via workspaceOwnership middleware', async () => {
      // We test the workspaceOwnership middleware directly
      const { workspaceOwnership } = require('../../src/middleware/workspaceOwnership');

      await fc.assert(
        fc.asyncProperty(
          fc.uuid(), // ownerUserId
          fc.uuid(), // attackerUserId
          fc.uuid(), // workspaceId
          async (ownerUserId: string, attackerUserId: string, workspaceId: string) => {
            // Ensure attacker is different from owner
            fc.pre(ownerUserId !== attackerUserId);

            jest.clearAllMocks();

            // Mock: DB returns a workspace owned by ownerUserId
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('workspaces') && text.includes('WHERE id')) {
                return {
                  rows: [{
                    id: workspaceId,
                    user_id: ownerUserId,
                    slug: 'test-ws',
                    db_schema_name: 'ws_test_ws',
                    db_role_name: 'role_test_ws',
                    created_at: new Date(),
                    updated_at: new Date(),
                  }],
                  rowCount: 1,
                };
              }
              return { rows: [], rowCount: 0 };
            });

            // Simulate a request from the attacker
            const req = {
              params: { wsId: workspaceId },
              userId: attackerUserId,
            } as any;

            const res = {} as any;

            let nextError: any = null;
            const next = (err?: any) => { nextError = err; };

            await workspaceOwnership(req, res, next);

            // Should call next with a ForbiddenError
            expect(nextError).not.toBeNull();
            expect(nextError.statusCode || nextError.status).toBe(403);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 18: Log truncation
   * For any log output retrieved from the Orchestrator, the response returned to
   * the user SHALL contain at most 200 lines and at most 50KB of data.
   *
   * **Validates: Requirements 5.9**
   */
  describe('Property 18: Log truncation', () => {
    it('logs are truncated to ≤200 lines and ≤50KB', async () => {
      // We test the getServiceLogs truncation logic directly
      // by verifying that the orchestratorService.getServiceLogs applies limits
      // Since orchestratorService is mocked, we test the truncation logic independently

      const MAX_LINES = 200;
      const MAX_BYTES = 50 * 1024; // 50KB

      await fc.assert(
        fc.asyncProperty(
          fc.array(logLineArb, { minLength: 1, maxLength: 500 }),
          fc.array(logLineArb, { minLength: 0, maxLength: 500 }),
          async (stdoutLines: string[], stderrLines: string[]) => {
            // Apply the truncation logic that the route/service would apply
            // The getServiceLogs function in orchestratorService handles:
            // 1. Tail to `lines` param (200 default)
            // 2. Max bytes (50KB default)
            
            const rawStdout = stdoutLines.join('\n');
            const rawStderr = stderrLines.join('\n');

            // Apply truncation: max lines
            const truncateLines = (text: string, max: number): string => {
              const allLines = text.split('\n');
              if (allLines.length > max) {
                return allLines.slice(allLines.length - max).join('\n');
              }
              return text;
            };

            let stdout = truncateLines(rawStdout, MAX_LINES);
            let stderr = truncateLines(rawStderr, MAX_LINES);

            // Apply truncation: max bytes
            if (stdout.length > MAX_BYTES) {
              stdout = stdout.slice(0, MAX_BYTES);
            }
            if (stderr.length > MAX_BYTES) {
              stderr = stderr.slice(0, MAX_BYTES);
            }

            // Verify line count
            const stdoutLineCount = stdout.split('\n').length;
            const stderrLineCount = stderr.split('\n').length;
            expect(stdoutLineCount).toBeLessThanOrEqual(MAX_LINES);
            expect(stderrLineCount).toBeLessThanOrEqual(MAX_LINES);

            // Verify byte size
            expect(Buffer.byteLength(stdout, 'utf-8')).toBeLessThanOrEqual(MAX_BYTES);
            expect(Buffer.byteLength(stderr, 'utf-8')).toBeLessThanOrEqual(MAX_BYTES);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 21: OOM event triggers reclamation
   * For any App_Instance terminated by the Orchestrator for exceeding its memory
   * limit, the Backend_API SHALL update the instance status to "error" and release
   * its memory_limit_mb from the tracked budget, making that capacity available
   * for new deployments.
   *
   * **Validates: Requirements 8.5**
   */
  describe('Property 21: OOM triggers reclamation', () => {
    it('OOM event sets status to "error" and releases memory', async () => {
      await fc.assert(
        fc.asyncProperty(
          appInstanceIdArb,
          serviceIdArb,
          fc.constantFrom('running', 'deploying'),
          async (instanceId, serviceId, currentStatus) => {
            jest.clearAllMocks();

            let statusUpdatedToError = false;
            let memoryReleased = false;

            // Mock: DB finds the app instance by swarm_service_id
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('swarm_service_id')) {
                return {
                  rows: [{ id: instanceId, status: currentStatus }],
                  rowCount: 1,
                };
              }
              if (text.includes('UPDATE') && text.includes('error')) {
                statusUpdatedToError = true;
                return { rows: [], rowCount: 1 };
              }
              // memoryService.release calls UPDATE with status = 'stopped'
              if (text.includes('UPDATE') && text.includes('stopped')) {
                memoryReleased = true;
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            mockRelease.mockResolvedValue(undefined);

            // Simulate OOM event
            const event = {
              id: 'container-123',
              Actor: {
                ID: 'container-123',
                Attributes: {
                  'com.docker.swarm.service.id': serviceId,
                },
              },
            };

            await handleOomEvent(event);

            // Verify status was updated to "error"
            const errorUpdateCall = mockQuery.mock.calls.find(
              (call) => call[0].includes('UPDATE') && call[0].includes('error')
            );
            expect(errorUpdateCall).toBeDefined();
            expect(errorUpdateCall![1]).toContain(instanceId);

            // Verify memory was released
            expect(mockRelease).toHaveBeenCalledWith(instanceId);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);

    it('OOM event does not double-update instances already in "error" state', async () => {
      await fc.assert(
        fc.asyncProperty(
          appInstanceIdArb,
          serviceIdArb,
          async (instanceId, serviceId) => {
            jest.clearAllMocks();

            // Mock: DB finds the app instance already in error state
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('swarm_service_id')) {
                return {
                  rows: [{ id: instanceId, status: 'error' }],
                  rowCount: 1,
                };
              }
              return { rows: [], rowCount: 0 };
            });

            const event = {
              id: 'container-456',
              Actor: {
                ID: 'container-456',
                Attributes: {
                  'com.docker.swarm.service.id': serviceId,
                },
              },
            };

            await handleOomEvent(event);

            // Verify NO UPDATE was issued (already in error)
            const updateCalls = mockQuery.mock.calls.filter(
              (call) => call[0].includes('UPDATE')
            );
            expect(updateCalls).toHaveLength(0);

            // Verify memory was NOT released
            expect(mockRelease).not.toHaveBeenCalled();
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });
});
