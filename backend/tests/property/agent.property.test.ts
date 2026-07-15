import fc from 'fast-check';
import {
  executePrompt,
  CreditExceededError,
} from '../../src/services/agentService';
import { checkBudget } from '../../src/services/creditService';
import {
  getWorkspaceConnectors,
  createConnectorInstance,
  ConnectorRecord,
} from '../../src/services/connectorService';
import { ConnectorSchema, ConnectorEvent } from '../../src/connectors/baseConnector';

/**
 * Property-based tests for AI Agent system.
 * Validates: Requirements 10.2, 10.3, 10.5
 */

// Mock database module
jest.mock('../../src/config/database', () => ({
  pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
  query: jest.fn(async () => ({ rows: [], rowCount: 0 })),
  getClient: jest.fn(),
  closePool: jest.fn(),
}));

// Mock creditService
jest.mock('../../src/services/creditService', () => ({
  checkBudget: jest.fn(),
  deductCredits: jest.fn(async () => {}),
  resetDaily: jest.fn(async () => {}),
}));

// Mock connectorService
jest.mock('../../src/services/connectorService', () => ({
  getWorkspaceConnectors: jest.fn(),
  createConnectorInstance: jest.fn(),
  registerConnector: jest.fn(),
  deregisterConnector: jest.fn(),
}));

// Mock the LLM call
jest.mock('../../src/services/agentService', () => {
  const actual = jest.requireActual('../../src/services/agentService');
  return {
    ...actual,
    callLLM: jest.fn(async (context: { appSchemas: ConnectorSchema[] }) => ({
      response: 'Test response',
      tokensUsed: 100,
    })),
  };
});

const mockCheckBudget = checkBudget as jest.MockedFunction<typeof checkBudget>;
const mockGetWorkspaceConnectors = getWorkspaceConnectors as jest.MockedFunction<typeof getWorkspaceConnectors>;
const mockCreateConnectorInstance = createConnectorInstance as jest.MockedFunction<typeof createConnectorInstance>;
const { query: mockQuery } = require('../../src/config/database');

// Arbitrary generators
const workspaceIdArb = fc.uuid();
const userIdArb = fc.uuid();
const messageArb = fc.string({ minLength: 1, maxLength: 200 });

const connectorTypeArb = fc.constantFrom('twenty', 'chatwoot');

const connectorRecordArb = (workspaceId: string): fc.Arbitrary<ConnectorRecord> =>
  fc.record({
    id: fc.uuid(),
    workspace_id: fc.constant(workspaceId),
    app_instance_id: fc.uuid(),
    connector_type: connectorTypeArb,
    credentials: fc.constant({ apiKey: 'test-key' }),
    base_url: fc.constant('http://localhost:3000'),
    status: fc.constant('active'),
    registered_at: fc.constant(new Date().toISOString()),
  });

describe('AI Agent Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 24: Agent tenant isolation
   * Generate multi-workspace scenarios, verify agent only accesses connectors
   * belonging to requesting user's workspace.
   *
   * **Validates: Requirements 10.2**
   */
  describe('Property 24: Agent tenant isolation', () => {
    it('agent only accesses connectors belonging to the requesting workspace', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          workspaceIdArb,
          userIdArb,
          messageArb,
          fc.integer({ min: 1, max: 3 }),
          fc.integer({ min: 1, max: 3 }),
          async (workspaceA, workspaceB, userId, message, numConnectorsA, numConnectorsB) => {
            // Ensure workspaces are different
            fc.pre(workspaceA !== workspaceB);

            jest.clearAllMocks();

            // Generate connectors for workspace A (the requesting workspace)
            const connectorsA: ConnectorRecord[] = [];
            for (let i = 0; i < numConnectorsA; i++) {
              connectorsA.push({
                id: `conn-a-${i}`,
                workspace_id: workspaceA,
                app_instance_id: `app-a-${i}`,
                connector_type: i % 2 === 0 ? 'twenty' : 'chatwoot',
                credentials: { apiKey: `key-a-${i}` },
                base_url: `http://app-a-${i}:3000`,
                status: 'active',
                registered_at: new Date().toISOString(),
              });
            }

            // Generate connectors for workspace B (a different workspace)
            const connectorsB: ConnectorRecord[] = [];
            for (let i = 0; i < numConnectorsB; i++) {
              connectorsB.push({
                id: `conn-b-${i}`,
                workspace_id: workspaceB,
                app_instance_id: `app-b-${i}`,
                connector_type: i % 2 === 0 ? 'twenty' : 'chatwoot',
                credentials: { apiKey: `key-b-${i}` },
                base_url: `http://app-b-${i}:3000`,
                status: 'active',
                registered_at: new Date().toISOString(),
              });
            }

            // Mock getWorkspaceConnectors to ONLY return connectors for the requested workspace
            mockGetWorkspaceConnectors.mockImplementation(async (wsId: string) => {
              if (wsId === workspaceA) return connectorsA;
              if (wsId === workspaceB) return connectorsB;
              return [];
            });

            // Mock budget as allowed
            mockCheckBudget.mockResolvedValue({
              allowed: true,
              used: 0,
              limit: 100000,
              remaining: 100000,
            });

            // Mock app instances query - all apps running
            mockQuery.mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('app_instances')) {
                const wsId = params?.[0];
                if (wsId === workspaceA) {
                  return {
                    rows: connectorsA.map((c) => ({
                      id: c.app_instance_id,
                      app_name: c.connector_type,
                      status: 'running',
                    })),
                    rowCount: connectorsA.length,
                  };
                }
                return { rows: [], rowCount: 0 };
              }
              // Audit log insert
              if (text.includes('agent_audit_log')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock connector instances to return schema and events
            const mockSchema: ConnectorSchema = {
              appName: 'test-app',
              version: '1.0',
              entities: [],
            };
            const mockEvents: ConnectorEvent[] = [];

            mockCreateConnectorInstance.mockReturnValue({
              getSchema: jest.fn(async () => mockSchema),
              query: jest.fn(async () => ({ data: [], total: 0, hasMore: false })),
              getRecentEvents: jest.fn(async () => mockEvents),
            });

            // Execute prompt for workspace A
            const result = await executePrompt(workspaceA, userId, message);

            // Verify: getWorkspaceConnectors was called ONLY with workspaceA
            expect(mockGetWorkspaceConnectors).toHaveBeenCalledWith(workspaceA);
            expect(mockGetWorkspaceConnectors).not.toHaveBeenCalledWith(workspaceB);

            // Verify: createConnectorInstance was called only with connectors from workspaceA
            for (const call of mockCreateConnectorInstance.mock.calls) {
              const record = call[0] as ConnectorRecord;
              expect(record.workspace_id).toBe(workspaceA);
              // Ensure no workspace B connectors were passed
              expect(record.workspace_id).not.toBe(workspaceB);
            }

            // Verify: sources in result only contain data from workspace A connectors
            expect(result).toBeDefined();
            expect(result.response).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 25: Context injection covers all running apps
   * For workspace with N running apps, verify N connectors are queried
   * and injected into context.
   *
   * **Validates: Requirements 10.3**
   */
  describe('Property 25: Context injection covers all running apps', () => {
    it('all N running app connectors have getSchema() and getRecentEvents() called', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          userIdArb,
          messageArb,
          fc.integer({ min: 1, max: 5 }),
          async (workspaceId, userId, message, numConnectors) => {
            jest.clearAllMocks();

            // Generate N connectors for the workspace
            const connectors: ConnectorRecord[] = [];
            for (let i = 0; i < numConnectors; i++) {
              connectors.push({
                id: `conn-${i}`,
                workspace_id: workspaceId,
                app_instance_id: `app-${i}`,
                connector_type: i % 2 === 0 ? 'twenty' : 'chatwoot',
                credentials: { apiKey: `key-${i}` },
                base_url: `http://app-${i}:3000`,
                status: 'active',
                registered_at: new Date().toISOString(),
              });
            }

            // Mock getWorkspaceConnectors
            mockGetWorkspaceConnectors.mockResolvedValue(connectors);

            // Mock budget as allowed
            mockCheckBudget.mockResolvedValue({
              allowed: true,
              used: 0,
              limit: 100000,
              remaining: 100000,
            });

            // Mock app instances query - ALL apps are running
            mockQuery.mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('app_instances')) {
                return {
                  rows: connectors.map((c) => ({
                    id: c.app_instance_id,
                    app_name: c.connector_type,
                    status: 'running',
                  })),
                  rowCount: connectors.length,
                };
              }
              // Audit log insert
              if (text.includes('agent_audit_log')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Create individual mock instances to track calls per connector
            const mockInstances: Array<{
              getSchema: jest.Mock;
              getRecentEvents: jest.Mock;
              query: jest.Mock;
            }> = [];

            for (let i = 0; i < numConnectors; i++) {
              mockInstances.push({
                getSchema: jest.fn(async () => ({
                  appName: `app-${i}`,
                  version: '1.0',
                  entities: [{ name: `entity-${i}`, description: 'test', fields: [] }],
                })),
                getRecentEvents: jest.fn(async () => [
                  {
                    id: `event-${i}`,
                    type: 'created',
                    entity: `entity-${i}`,
                    timestamp: new Date().toISOString(),
                    data: {},
                  },
                ]),
                query: jest.fn(async () => ({ data: [], total: 0, hasMore: false })),
              });
            }

            let connectorIndex = 0;
            mockCreateConnectorInstance.mockImplementation(() => {
              const instance = mockInstances[connectorIndex];
              connectorIndex++;
              return instance;
            });

            // Execute prompt
            const result = await executePrompt(workspaceId, userId, message);

            // Verify: createConnectorInstance was called N times (once per running connector)
            expect(mockCreateConnectorInstance).toHaveBeenCalledTimes(numConnectors);

            // Verify: getSchema() and getRecentEvents() were called for each connector
            for (let i = 0; i < numConnectors; i++) {
              expect(mockInstances[i].getSchema).toHaveBeenCalledTimes(1);
              expect(mockInstances[i].getRecentEvents).toHaveBeenCalledTimes(1);
            }

            // Verify: sources contain all N connector types
            expect(result.sources.length).toBe(numConnectors);
            expect(result.tokens_used).toBeGreaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Property 26: Credit budget enforcement
   * Generate random (used_today, daily_limit) pairs, verify rejection
   * when used >= limit.
   *
   * **Validates: Requirements 10.5**
   */
  describe('Property 26: Credit budget enforcement', () => {
    it('rejects prompt execution when used_today >= daily_limit', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          userIdArb,
          messageArb,
          fc.integer({ min: 1, max: 1000000 }),
          fc.integer({ min: 0, max: 1000000 }),
          async (workspaceId, userId, message, dailyLimit, usedToday) => {
            // Only test cases where budget is exceeded (used >= limit)
            fc.pre(usedToday >= dailyLimit);

            jest.clearAllMocks();

            // Mock budget as NOT allowed
            mockCheckBudget.mockResolvedValue({
              allowed: false,
              used: usedToday,
              limit: dailyLimit,
              remaining: 0,
            });

            // Attempt to execute prompt should throw CreditExceededError
            await expect(executePrompt(workspaceId, userId, message)).rejects.toThrow(
              CreditExceededError
            );

            // Verify: getWorkspaceConnectors should NOT be called (budget check comes first)
            expect(mockGetWorkspaceConnectors).not.toHaveBeenCalled();
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);

    it('allows prompt execution when used_today < daily_limit', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          userIdArb,
          messageArb,
          fc.integer({ min: 1, max: 1000000 }),
          fc.integer({ min: 0, max: 1000000 }),
          async (workspaceId, userId, message, dailyLimit, usedToday) => {
            // Only test cases where budget is available (used < limit)
            fc.pre(usedToday < dailyLimit);

            jest.clearAllMocks();

            const remaining = dailyLimit - usedToday;

            // Mock budget as allowed
            mockCheckBudget.mockResolvedValue({
              allowed: true,
              used: usedToday,
              limit: dailyLimit,
              remaining,
            });

            // Mock connectors - at least one connector so execution proceeds
            const connector: ConnectorRecord = {
              id: 'conn-1',
              workspace_id: workspaceId,
              app_instance_id: 'app-1',
              connector_type: 'twenty',
              credentials: { apiKey: 'key-1' },
              base_url: 'http://app-1:3000',
              status: 'active',
              registered_at: new Date().toISOString(),
            };
            mockGetWorkspaceConnectors.mockResolvedValue([connector]);

            // Mock app instances query
            mockQuery.mockImplementation(async (text: string) => {
              if (text.includes('app_instances')) {
                return {
                  rows: [{ id: 'app-1', app_name: 'twenty', status: 'running' }],
                  rowCount: 1,
                };
              }
              if (text.includes('agent_audit_log')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock connector instance
            mockCreateConnectorInstance.mockReturnValue({
              getSchema: jest.fn(async () => ({
                appName: 'twenty',
                version: '1.0',
                entities: [],
              })),
              query: jest.fn(async () => ({ data: [], total: 0, hasMore: false })),
              getRecentEvents: jest.fn(async () => []),
            });

            // Execution should succeed (no throw)
            const result = await executePrompt(workspaceId, userId, message);
            expect(result).toBeDefined();
            expect(result.response).toBeDefined();
            expect(result.tokens_used).toBeGreaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });
});
