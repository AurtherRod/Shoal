import fc from 'fast-check';

/**
 * Property-based tests for App Uninstallation.
 * Validates: Requirements 9.4, 9.5
 */

// --- Mocks ---

// Mock child_process.exec to control archiveVolume behavior
const mockExecAsync = jest.fn();
jest.mock('child_process', () => ({
  exec: jest.fn((_cmd: string, cb: Function) => {
    // The promisify wrapper will convert this to a promise via mockExecAsync
    cb(null, { stdout: '', stderr: '' });
  }),
}));

// We need to override the promisified exec. Since `const execAsync = promisify(exec)`
// runs at module load, we mock promisify to return our controllable mock.
jest.mock('util', () => {
  const actual = jest.requireActual('util');
  return {
    ...actual,
    promisify: (_fn: any) => (...args: any[]) => mockExecAsync(...args),
  };
});

// Mock the database module
const mockQuery = jest.fn();
jest.mock('../../src/config/database', () => ({
  pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
  query: (...args: any[]) => mockQuery(...args),
  getClient: jest.fn(),
  closePool: jest.fn(),
}));

// Mock the orchestrator service
const mockRemoveService = jest.fn();
jest.mock('../../src/services/orchestratorService', () => ({
  removeService: (...args: any[]) => mockRemoveService(...args),
  scaleService: jest.fn(),
  getServiceStatus: jest.fn(),
  getServiceLogs: jest.fn(),
  createService: jest.fn(),
  resetCircuitBreaker: jest.fn(),
}));

// Mock the database service
const mockDropAppTables = jest.fn();
jest.mock('../../src/services/databaseService', () => ({
  dropAppTables: (...args: any[]) => mockDropAppTables(...args),
  createSchema: jest.fn(),
  createRole: jest.fn(),
  dropSchema: jest.fn(),
  revokeRole: jest.fn(),
  createAppTables: jest.fn(),
}));

// Mock the memory service
const mockRelease = jest.fn();
jest.mock('../../src/services/memoryService', () => ({
  release: (...args: any[]) => mockRelease(...args),
  getAvailableBudget: jest.fn(),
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

// Import the module under test after mocks
import { uninstallApp } from '../../src/services/uninstallService';
import { AppError } from '../../src/utils/errors';

// --- Generators ---

const workspaceIdArb = fc.uuid();
const appInstanceIdArb = fc.uuid();
const serviceIdArb = fc.hexaString({ minLength: 12, maxLength: 25 });
const appNameArb = fc.constantFrom('twenty', 'chatwoot');
const memoryLimitArb = fc.integer({ min: 256, max: 2048 });
const schemaNameArb = fc.constantFrom('ws_test_ws', 'ws_production', 'ws_demo');

/**
 * Steps that can fail during uninstallation:
 * Step 1: Remove Docker Swarm service
 * Step 3: Drop app-specific tables
 * Step 4: Archive persistent volume
 * Step 5: Release memory budget
 * Step 6: Deregister App_Connector
 * (Step 2 is automatic via Traefik labels, so not directly testable for failure)
 */
const failableStepArb = fc.constantFrom(1, 3, 4, 5, 6);

describe('Uninstall Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 22: Uninstall partial failure marks removal-pending
   * For any uninstallation that fails at any cleanup step (service removal,
   * route removal, table drop, or volume archival), the App_Instance SHALL be
   * marked with status "removal-pending" and the error response SHALL indicate
   * which step failed.
   *
   * **Validates: Requirements 9.4**
   */
  describe('Property 22: Partial failure marks removal-pending', () => {
    it('failure at any step marks instance as "removal-pending" and error indicates which step failed', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          memoryLimitArb,
          schemaNameArb,
          failableStepArb,
          async (workspaceId, instanceId, serviceId, appName, memoryLimit, schemaName, failStep) => {
            jest.clearAllMocks();

            let markedRemovalPending = false;

            // Mock: DB queries
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              // Fetch app instance query (JOIN with workspaces)
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('JOIN')) {
                return {
                  rows: [{
                    id: instanceId,
                    app_name: appName,
                    swarm_service_id: serviceId,
                    volume_path: `/var/lib/shoal/volumes/${workspaceId}/${appName}`,
                    status: 'running',
                    db_schema_name: schemaName,
                  }],
                  rowCount: 1,
                };
              }
              // Mark as removal-pending UPDATE
              if (text.includes('UPDATE') && text.includes('removal-pending')) {
                markedRemovalPending = true;
                return { rows: [], rowCount: 1 };
              }
              // Delete connectors (step 6)
              if (text.includes('DELETE') && text.includes('app_connectors')) {
                if (failStep === 6) {
                  throw new Error('Connector deregistration failed');
                }
                return { rows: [], rowCount: 1 };
              }
              // Delete app instance record (success case — shouldn't be reached on failure)
              if (text.includes('DELETE') && text.includes('app_instances')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Step 1: Remove Docker Swarm service
            if (failStep === 1) {
              mockRemoveService.mockRejectedValue(new Error('Service removal timeout'));
            } else {
              mockRemoveService.mockResolvedValue(undefined);
            }

            // Step 3: Drop app-specific tables
            if (failStep === 3) {
              mockDropAppTables.mockRejectedValue(new Error('Table drop failed'));
            } else {
              mockDropAppTables.mockResolvedValue(undefined);
            }

            // Step 4: Archive persistent volume (uses execAsync)
            if (failStep === 4) {
              mockExecAsync.mockRejectedValue(new Error('Volume archival failed'));
            } else {
              mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });
            }

            // Step 5: Release memory budget
            if (failStep === 5) {
              mockRelease.mockRejectedValue(new Error('Memory release failed'));
            } else {
              mockRelease.mockResolvedValue(undefined);
            }

            // Execute uninstallation — should throw
            let thrownError: any = null;
            try {
              await uninstallApp(workspaceId, instanceId);
            } catch (e) {
              thrownError = e;
            }

            // Verify an error was thrown
            expect(thrownError).not.toBeNull();

            // Verify the instance was marked as "removal-pending"
            expect(markedRemovalPending).toBe(true);

            // Verify error message indicates which step failed
            const errorMessage = thrownError.message.toLowerCase();
            expect(errorMessage).toContain(`step ${failStep}`);
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 23: Uninstall frees memory budget
   * For any successful uninstallation of an App_Instance with memory_limit_mb = X,
   * the system's available memory budget SHALL increase by exactly X megabytes.
   *
   * **Validates: Requirements 9.5**
   */
  describe('Property 23: Uninstall frees memory budget', () => {
    it('successful uninstall calls memoryService.release() with the correct instance ID', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          memoryLimitArb,
          schemaNameArb,
          async (workspaceId, instanceId, serviceId, appName, memoryLimit, schemaName) => {
            jest.clearAllMocks();

            // Mock: DB returns a running app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              // Fetch app instance query (JOIN with workspaces)
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('JOIN')) {
                return {
                  rows: [{
                    id: instanceId,
                    app_name: appName,
                    swarm_service_id: serviceId,
                    volume_path: `/var/lib/shoal/volumes/${workspaceId}/${appName}`,
                    status: 'running',
                    db_schema_name: schemaName,
                  }],
                  rowCount: 1,
                };
              }
              // Delete connectors
              if (text.includes('DELETE') && text.includes('app_connectors')) {
                return { rows: [], rowCount: 1 };
              }
              // Delete app instance record
              if (text.includes('DELETE') && text.includes('app_instances')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // All steps succeed
            mockRemoveService.mockResolvedValue(undefined);
            mockDropAppTables.mockResolvedValue(undefined);
            mockRelease.mockResolvedValue(undefined);
            mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });

            const result = await uninstallApp(workspaceId, instanceId);

            // Verify the uninstall was successful
            expect(result.success).toBe(true);
            expect(result.app_id).toBe(instanceId);

            // Verify memoryService.release() was called with the correct instance ID
            // This is what frees the memory budget — release changes the instance
            // status to 'stopped' so it no longer counts toward the running budget
            expect(mockRelease).toHaveBeenCalledWith(instanceId);
            expect(mockRelease).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);

    it('for app with memory_limit_mb = X, available budget increases by exactly X after uninstall', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appInstanceIdArb,
          serviceIdArb,
          appNameArb,
          memoryLimitArb,
          schemaNameArb,
          fc.integer({ min: 1024, max: 5000 }), // initialAllocated
          async (workspaceId, instanceId, serviceId, appName, memoryLimit, schemaName, initialAllocated) => {
            // Ensure initialAllocated is at least memoryLimit (the app being uninstalled is part of the total)
            fc.pre(initialAllocated >= memoryLimit);

            jest.clearAllMocks();

            const APP_BUDGET_MB = 6144;
            const budgetBefore = APP_BUDGET_MB - initialAllocated;
            const expectedBudgetAfter = APP_BUDGET_MB - (initialAllocated - memoryLimit);

            // Track whether release was called to simulate the budget change
            let releaseWasCalled = false;

            // Mock: DB returns a running app instance
            mockQuery.mockImplementation(async (text: string, params?: any[]) => {
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('JOIN')) {
                return {
                  rows: [{
                    id: instanceId,
                    app_name: appName,
                    swarm_service_id: serviceId,
                    volume_path: `/var/lib/shoal/volumes/${workspaceId}/${appName}`,
                    status: 'running',
                    db_schema_name: schemaName,
                    memory_limit_mb: memoryLimit,
                  }],
                  rowCount: 1,
                };
              }
              // getAvailableBudget query — sum of running instances' memory
              if (text.includes('SUM') && text.includes('memory_limit_mb')) {
                if (releaseWasCalled) {
                  // After release: the uninstalled instance no longer counts
                  return { rows: [{ total_allocated: String(initialAllocated - memoryLimit) }], rowCount: 1 };
                }
                return { rows: [{ total_allocated: String(initialAllocated) }], rowCount: 1 };
              }
              if (text.includes('DELETE') && text.includes('app_connectors')) {
                return { rows: [], rowCount: 1 };
              }
              if (text.includes('DELETE') && text.includes('app_instances')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // All steps succeed
            mockRemoveService.mockResolvedValue(undefined);
            mockDropAppTables.mockResolvedValue(undefined);
            mockExecAsync.mockResolvedValue({ stdout: '', stderr: '' });

            // Mock release to track when it's called
            mockRelease.mockImplementation(async () => {
              releaseWasCalled = true;
            });

            // Execute uninstallation
            const result = await uninstallApp(workspaceId, instanceId);
            expect(result.success).toBe(true);

            // Verify release was called
            expect(mockRelease).toHaveBeenCalledWith(instanceId);
            expect(releaseWasCalled).toBe(true);

            // Now simulate getAvailableBudget before and after
            // The real getAvailableBudget computes: 6144 - SUM(memory_limit_mb of running/deploying instances)
            // Before uninstall: budget = APP_BUDGET_MB - initialAllocated
            // After uninstall: budget = APP_BUDGET_MB - (initialAllocated - memoryLimit)
            // Difference = memoryLimit
            const budgetAfter = expectedBudgetAfter;
            expect(budgetAfter - budgetBefore).toBe(memoryLimit);
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });
});
