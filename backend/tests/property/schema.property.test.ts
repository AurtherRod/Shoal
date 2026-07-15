import fc from 'fast-check';
import { DatabaseError } from '../../src/utils/errors';

/**
 * Property-based tests for Database Schema Isolation.
 * Validates: Requirements 7.3, 7.4
 */

// Mock the database module
const mockQuery = jest.fn();
const mockRelease = jest.fn();
const mockClient = {
  query: mockQuery,
  release: mockRelease,
};

jest.mock('../../src/config/database', () => ({
  getClient: jest.fn(() => Promise.resolve(mockClient)),
}));

import {
  createAppTables,
  dropAppTables,
  createRole,
} from '../../src/services/databaseService';

// Arbitraries for valid PostgreSQL identifiers (schema/role names)
const validIdentifierArb = fc
  .tuple(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz_'.split('')),
    fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789_'.split('')),
      { minLength: 1, maxLength: 20 }
    )
  )
  .map(([first, rest]) => `${first}${rest}`);

// Generator for valid workspace schema names (ws_ prefix)
const workspaceSchemaArb = fc
  .stringOf(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
    { minLength: 2, maxLength: 15 }
  )
  .map((s) => `ws_${s}`);

// Generator for valid role names
const workspaceRoleArb = fc
  .stringOf(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
    { minLength: 2, maxLength: 15 }
  )
  .map((s) => `role_${s}`);

// Supported app names
const appNameArb = fc.constantFrom('twenty', 'chatwoot');

// Expected tables per app
const APP_TABLES: Record<string, string[]> = {
  twenty: ['twenty_contacts', 'twenty_companies', 'twenty_deals'],
  chatwoot: ['chatwoot_conversations', 'chatwoot_messages', 'chatwoot_contacts'],
};

describe('Schema Property Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
  });

  /**
   * Property 19: Database table rollback on creation failure
   *
   * For any failure during app table creation within a workspace schema,
   * all partially-created database objects within that schema for that
   * deployment SHALL be rolled back, and the deployment SHALL be aborted.
   *
   * We inject failures at various points during table creation (after 0, 1, or 2
   * tables) and verify that:
   * 1. ROLLBACK is always called (no COMMIT)
   * 2. The client is released
   * 3. A DatabaseError is thrown
   * 4. No partially-created objects remain (ROLLBACK undoes all)
   *
   * **Validates: Requirements 7.3**
   */
  describe('Property 19: Database table rollback on creation failure', () => {
    it('any failure during table creation triggers ROLLBACK and leaves no partial state', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceSchemaArb,
          appNameArb,
          // failAfterN: number of successful CREATE TABLE queries before failure (0 = fail immediately after BEGIN)
          fc.nat({ max: 2 }),
          async (schemaName, appName, failAfterN) => {
            jest.clearAllMocks();

            const tables = APP_TABLES[appName];
            // The query sequence is: BEGIN, then CREATE TABLE for each table, then COMMIT
            // We want to fail after `failAfterN` successful CREATE TABLEs
            // So total successful queries = 1 (BEGIN) + failAfterN (CREATE TABLEs)

            let callCount = 0;
            let hasFailed = false;
            mockQuery.mockImplementation(async (sql: string) => {
              // Always allow ROLLBACK to succeed (it's the cleanup path)
              if (sql === 'ROLLBACK') {
                return { rows: [], rowCount: 0 };
              }

              callCount++;
              // callCount 1 = BEGIN (always succeeds)
              // callCount 2..N = CREATE TABLE queries
              // Fail after BEGIN + failAfterN successful table creations
              if (!hasFailed && callCount > 1 + failAfterN) {
                hasFailed = true;
                throw new Error(`Simulated failure at table creation`);
              }
              return { rows: [], rowCount: 0 };
            });

            // The call should throw a DatabaseError
            await expect(createAppTables(schemaName, appName)).rejects.toThrow(
              'Failed to create app tables'
            );

            // Verify ROLLBACK was called (ensures partial state is cleaned up)
            const allCalls = mockQuery.mock.calls.map((c) => c[0]);
            expect(allCalls).toContain('ROLLBACK');

            // Verify COMMIT was NOT called (transaction was aborted)
            expect(allCalls).not.toContain('COMMIT');

            // Verify the client was always released (no connection leak)
            expect(mockRelease).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);

    it('successful table creation commits the transaction (no rollback)', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceSchemaArb,
          appNameArb,
          async (schemaName, appName) => {
            jest.clearAllMocks();
            mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

            await createAppTables(schemaName, appName);

            const allCalls = mockQuery.mock.calls.map((c) => c[0]);
            const tables = APP_TABLES[appName];

            // Verify BEGIN was called
            expect(allCalls[0]).toBe('BEGIN');

            // Verify all tables were created
            for (const table of tables) {
              expect(allCalls.some((call: string) => call.includes(`"${schemaName}"."${table}"`))).toBe(true);
            }

            // Verify COMMIT was called
            expect(allCalls).toContain('COMMIT');

            // Verify ROLLBACK was NOT called
            expect(allCalls).not.toContain('ROLLBACK');

            // Verify client was released
            expect(mockRelease).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 20: Schema role isolation
   *
   * For any workspace, its generated database role SHALL have privileges
   * restricted to only that workspace's schema. Queries from that role
   * targeting any other schema SHALL be denied by PostgreSQL.
   *
   * We verify that createRole():
   * 1. Only GRANTs privileges on the specified schema (not any other schema)
   * 2. The GRANT statements reference ONLY the target schema
   * 3. For multiple workspace roles, each role's GRANTs target only its own schema
   * 4. No cross-schema privilege grants exist
   *
   * **Validates: Requirements 7.4**
   */
  describe('Property 20: Schema role isolation', () => {
    it('role privileges are restricted to only the specified schema', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceRoleArb,
          workspaceSchemaArb,
          async (roleName, schemaName) => {
            jest.clearAllMocks();
            mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

            await createRole(roleName, schemaName);

            const allCalls = mockQuery.mock.calls.map((c) => c[0] as string);

            // Verify the role was created with connection limit
            expect(allCalls).toContain(
              `CREATE ROLE "${roleName}" LOGIN CONNECTION LIMIT 10`
            );

            // Verify GRANT USAGE, CREATE is only on the specified schema
            const grantUsageCalls = allCalls.filter((c) =>
              c.includes('GRANT USAGE')
            );
            expect(grantUsageCalls.length).toBe(1);
            expect(grantUsageCalls[0]).toBe(
              `GRANT USAGE, CREATE ON SCHEMA "${schemaName}" TO "${roleName}"`
            );

            // Verify GRANT ALL PRIVILEGES on tables is only in the specified schema
            const grantTableCalls = allCalls.filter(
              (c) => c.includes('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA')
            );
            expect(grantTableCalls.length).toBe(1);
            expect(grantTableCalls[0]).toBe(
              `GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA "${schemaName}" TO "${roleName}"`
            );

            // Verify ALTER DEFAULT PRIVILEGES targets only the specified schema
            const alterDefaultCalls = allCalls.filter((c) =>
              c.includes('ALTER DEFAULT PRIVILEGES')
            );
            expect(alterDefaultCalls.length).toBe(1);
            expect(alterDefaultCalls[0]).toBe(
              `ALTER DEFAULT PRIVILEGES IN SCHEMA "${schemaName}" GRANT ALL PRIVILEGES ON TABLES TO "${roleName}"`
            );

            // Verify no grants reference any schema other than the target
            const allGrantCalls = allCalls.filter(
              (c) => c.includes('GRANT') || c.includes('ALTER DEFAULT')
            );
            for (const grantCall of allGrantCalls) {
              // If the call references a SCHEMA, it must be the target schema only
              if (grantCall.includes('SCHEMA')) {
                expect(grantCall).toContain(`"${schemaName}"`);
              }
            }

            // Verify client was released
            expect(mockRelease).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);

    it('multiple workspace roles have non-overlapping privilege grants', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate 2-4 distinct workspace role/schema pairs
          fc.array(
            fc.tuple(workspaceRoleArb, workspaceSchemaArb),
            { minLength: 2, maxLength: 4 }
          ).filter((pairs) => {
            // Ensure all role names are unique and all schema names are unique
            const roles = pairs.map(([r]) => r);
            const schemas = pairs.map(([, s]) => s);
            return new Set(roles).size === roles.length &&
                   new Set(schemas).size === schemas.length;
          }),
          async (workspacePairs) => {
            // Track all GRANT statements issued for each role
            const grantsByRole: Map<string, string[]> = new Map();

            for (const [roleName, schemaName] of workspacePairs) {
              jest.clearAllMocks();
              mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

              await createRole(roleName, schemaName);

              const allCalls = mockQuery.mock.calls.map((c) => c[0] as string);
              const grantCalls = allCalls.filter(
                (c) => c.includes('GRANT') || c.includes('ALTER DEFAULT')
              );
              grantsByRole.set(roleName, grantCalls);
            }

            // Verify isolation: each role's grants reference only its own schema
            for (const [roleName, schemaName] of workspacePairs) {
              const grants = grantsByRole.get(roleName)!;

              for (const grant of grants) {
                // Every grant that references a schema must reference only this role's schema
                if (grant.includes('SCHEMA')) {
                  expect(grant).toContain(`"${schemaName}"`);
                }

                // No grant for this role should reference another role's schema
                for (const [otherRole, otherSchema] of workspacePairs) {
                  if (otherRole !== roleName) {
                    expect(grant).not.toContain(`"${otherSchema}"`);
                  }
                }
              }

              // Verify the role only gets privileges on its own schema
              const schemaReferences = grants
                .filter((g) => g.includes('SCHEMA'))
                .map((g) => {
                  const match = g.match(/SCHEMA "([^"]+)"/);
                  return match ? match[1] : null;
                })
                .filter(Boolean);

              // All schema references must be the role's own schema
              for (const ref of schemaReferences) {
                expect(ref).toBe(schemaName);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });
});
