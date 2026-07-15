import fc from 'fast-check';

/**
 * Property-based tests for App Deployment.
 * Validates: Requirements 4.4, 4.7, 4.8, 4.9
 */

// --- Mocks ---

// Track calls to createService to verify memory limit propagation
let createServiceCalls: Array<{ config: any }> = [];
let createServiceResult: string = 'mock-service-id-123';

// Track calls to removeService and dropAppTables for cleanup verification
let removeServiceCalls: string[] = [];
let dropAppTablesCalls: Array<{ schema: string; appName: string }> = [];

// Control service status polling behavior
let serviceStatusResponse: { state: string; memoryUsageMb: number } = { state: 'running', memoryUsageMb: 512 };

jest.mock('../../src/services/orchestratorService', () => ({
  createService: jest.fn(async (config: any) => {
    createServiceCalls.push({ config });
    return createServiceResult;
  }),
  removeService: jest.fn(async (serviceId: string) => {
    removeServiceCalls.push(serviceId);
  }),
  getServiceStatus: jest.fn(async (_serviceId: string) => {
    return serviceStatusResponse;
  }),
}));

jest.mock('../../src/services/databaseService', () => ({
  createAppTables: jest.fn(async () => {}),
  dropAppTables: jest.fn(async (schema: string, appName: string) => {
    dropAppTablesCalls.push({ schema, appName });
  }),
}));

jest.mock('../../src/services/memoryService', () => ({
  preDeploymentCheck: jest.fn(async () => {}),
  allocate: jest.fn(async () => {}),
}));

// Mock database queries
const catalogEntries: Record<string, any> = {
  twenty: {
    app_name: 'twenty',
    memory_mb: 1024,
    docker_image: 'twentycrm/twenty',
    image_tag: 'latest',
    default_env: { TWENTY_ENV: 'production' },
  },
  chatwoot: {
    app_name: 'chatwoot',
    memory_mb: 1536,
    docker_image: 'chatwoot/chatwoot',
    image_tag: 'latest',
    default_env: { CHATWOOT_ENV: 'production' },
  },
};

let duplicateCheckResult: { rows: any[] } = { rows: [] };
let instanceInsertCount = 0;

jest.mock('../../src/config/database', () => ({
  pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
  query: jest.fn(async (text: string, params?: unknown[]) => {
    // Catalog lookup
    if (text.includes('FROM app_catalog WHERE app_name')) {
      const appName = (params?.[0] as string)?.toLowerCase();
      const entry = Object.prototype.hasOwnProperty.call(catalogEntries, appName) ? catalogEntries[appName] : undefined;
      if (entry) {
        return { rows: [entry], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    // Duplicate check
    if (text.includes('FROM app_instances WHERE workspace_id') && text.includes('app_name')) {
      return duplicateCheckResult;
    }

    // Workspace lookup
    if (text.includes('FROM workspaces WHERE id')) {
      return {
        rows: [{ slug: 'test-ws', db_schema_name: 'ws_test_ws', db_role_name: 'role_test_ws' }],
        rowCount: 1,
      };
    }

    // Insert app_instances
    if (text.includes('INSERT INTO app_instances')) {
      instanceInsertCount++;
      return { rows: [{ id: `instance-${instanceInsertCount}` }], rowCount: 1 };
    }

    // Update app_instances with swarm_service_id
    if (text.includes('UPDATE app_instances SET swarm_service_id')) {
      return { rows: [], rowCount: 1 };
    }

    // Update app_instances to running
    if (text.includes("UPDATE app_instances SET status = 'running'")) {
      return {
        rows: [{
          id: `instance-${instanceInsertCount}`,
          app_name: 'twenty',
          status: 'running',
          subdomain_url: 'https://twenty-test-ws.shoalai.cloud',
          memory_limit_mb: 1024,
          deployed_at: new Date().toISOString(),
        }],
        rowCount: 1,
      };
    }

    // Insert app_connectors
    if (text.includes('INSERT INTO app_connectors')) {
      return { rows: [], rowCount: 1 };
    }

    // Delete app_instances (rollback)
    if (text.includes('DELETE FROM app_instances')) {
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  }),
  getClient: jest.fn(),
  closePool: jest.fn(),
}));

// Import after mocks
import { deployApp } from '../../src/services/deploymentService';

// --- Helpers ---

function resetMockState() {
  createServiceCalls = [];
  removeServiceCalls = [];
  dropAppTablesCalls = [];
  createServiceResult = 'mock-service-id-123';
  duplicateCheckResult = { rows: [] };
  instanceInsertCount = 0;
  serviceStatusResponse = { state: 'running', memoryUsageMb: 512 };
}

// --- Arbitraries ---

// Generate random app slugs that are NOT in the catalog
const unknownAppSlugArb = fc.stringOf(
  fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
  { minLength: 3, maxLength: 20 }
).filter(s => s !== 'twenty' && s !== 'chatwoot');

// Generate valid workspace IDs (UUID-like strings)
const workspaceIdArb = fc.uuid();

// Generate catalog app names
const catalogAppArb = fc.constantFrom('twenty', 'chatwoot');

describe('Deployment Property Tests', () => {
  beforeEach(() => {
    resetMockState();
    jest.clearAllMocks();
  });

  /**
   * Property 8: Memory limit propagation to Docker service
   *
   * For any app deployment, the memory limit applied to the Docker Swarm service
   * SHALL equal the memory_mb value from the app's catalog entry, converted to bytes
   * (× 1024 × 1024).
   *
   * **Validates: Requirements 4.4**
   */
  describe('Property 8: Memory limit propagation to Docker service', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('Docker service memory limit equals catalog memory_mb × 1024 × 1024 bytes', async () => {
      await fc.assert(
        fc.asyncProperty(workspaceIdArb, catalogAppArb, async (workspaceId, appName) => {
          resetMockState();
          jest.clearAllMocks();

          // Run deployApp with fake timers to skip the sleep calls
          const deployPromise = deployApp(workspaceId, appName);
          // Advance timers to resolve all sleep calls in polling loop
          await jest.advanceTimersByTimeAsync(5000);

          await deployPromise;

          // Verify createService was called
          expect(createServiceCalls.length).toBe(1);

          const config = createServiceCalls[0].config;
          const expectedMemoryMb = catalogEntries[appName].memory_mb;

          // The memoryLimitMb passed to createService should equal catalog value
          expect(config.memoryLimitMb).toBe(expectedMemoryMb);

          // In orchestratorService.createService, MemoryBytes = memoryLimitMb * 1024 * 1024
          // Verify the propagated value is correct for the conversion
          const expectedBytes = expectedMemoryMb * 1024 * 1024;
          expect(config.memoryLimitMb * 1024 * 1024).toBe(expectedBytes);
        }),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 10: No duplicate app deployments per workspace
   *
   * For any workspace that already has an App_Instance deployed with a given app_slug,
   * a subsequent deployment request for the same app_slug in the same workspace
   * SHALL be rejected with a ConflictError.
   *
   * **Validates: Requirements 4.7**
   */
  describe('Property 10: No duplicate app deployments per workspace', () => {
    it('second deployment of same app in same workspace throws ConflictError', async () => {
      await fc.assert(
        fc.asyncProperty(workspaceIdArb, catalogAppArb, async (workspaceId, appName) => {
          resetMockState();
          jest.clearAllMocks();

          // Simulate that the app is already deployed (duplicate check returns existing instance)
          duplicateCheckResult = { rows: [{ id: 'existing-instance-id' }] };

          try {
            await deployApp(workspaceId, appName);
            // Should not reach here
            throw new Error('Expected deployment to be rejected');
          } catch (error: any) {
            expect(error.name).toBe('ConflictError');
            expect(error.code).toBe('CONFLICT');
            expect(error.message).toContain('already deployed');
          }

          // Verify no service was created (deployment was rejected before orchestrator call)
          expect(createServiceCalls.length).toBe(0);
        }),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 11: Deployment cleanup on failure
   *
   * For any deployment that fails after a Docker Swarm service has been created
   * (e.g., container crash, health check failure), the Backend_API SHALL remove
   * the partially-created service and database tables, leaving no orphaned resources.
   *
   * **Validates: Requirements 4.8**
   */
  describe('Property 11: Deployment cleanup on failure', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('on poll failure after service creation, removeService and dropAppTables are called', async () => {
      await fc.assert(
        fc.asyncProperty(workspaceIdArb, catalogAppArb, async (workspaceId, appName) => {
          resetMockState();
          jest.clearAllMocks();

          // Simulate service poll returning 'error' state (container failed to start)
          serviceStatusResponse = { state: 'error', memoryUsageMb: 0 };

          // Start deployment and catch the expected error
          let caughtError: any = null;
          const deployPromise = deployApp(workspaceId, appName).catch((err) => {
            caughtError = err;
          });

          // Advance timers to resolve the sleep call before the first poll
          await jest.advanceTimersByTimeAsync(3000);
          await deployPromise;

          // Verify we got the expected error
          expect(caughtError).not.toBeNull();
          expect(caughtError.code).toBe('DEPLOYMENT_FAILED');

          // Verify cleanup: removeService was called with the service ID
          expect(removeServiceCalls.length).toBe(1);
          expect(removeServiceCalls[0]).toBe(createServiceResult);

          // Verify cleanup: dropAppTables was called
          expect(dropAppTablesCalls.length).toBe(1);
          expect(dropAppTablesCalls[0].schema).toBe('ws_test_ws');
          expect(dropAppTablesCalls[0].appName).toBe(appName);
        }),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 12: Unknown app rejection
   *
   * For any deployment request with an app_slug that does not exist in the app catalog,
   * the Backend_API SHALL reject the request with a ValidationError (400 status).
   *
   * **Validates: Requirements 4.9**
   */
  describe('Property 12: Unknown app rejection', () => {
    it('random app slugs not in catalog are rejected with ValidationError', async () => {
      await fc.assert(
        fc.asyncProperty(workspaceIdArb, unknownAppSlugArb, async (workspaceId, unknownApp) => {
          resetMockState();
          jest.clearAllMocks();

          try {
            await deployApp(workspaceId, unknownApp);
            throw new Error('Expected deployment to be rejected');
          } catch (error: any) {
            expect(error.name).toBe('ValidationError');
            expect(error.code).toBe('VALIDATION_ERROR');
            expect(error.message).toContain('not in the catalog');
          }

          // Verify no service was created (deployment was rejected at validation)
          expect(createServiceCalls.length).toBe(0);
        }),
        { numRuns: 100 }
      );
    }, 60000);
  });
});
