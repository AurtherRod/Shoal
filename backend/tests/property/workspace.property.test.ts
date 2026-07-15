import fc from 'fast-check';

/**
 * Property-based tests for Workspace provisioning.
 * Validates: Requirements 2.2, 2.4
 */

// Mock the database module
jest.mock('../../src/config/database', () => {
  const workspaces: Map<string, { id: string; user_id: string; slug: string; db_schema_name: string; db_role_name: string; created_at: string }> = new Map();

  return {
    pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
    query: jest.fn(async (text: string, params?: unknown[]) => {
      // Check existing workspace for user
      if (text.includes('SELECT id FROM workspaces WHERE user_id')) {
        const userId = params?.[0] as string;
        for (const ws of workspaces.values()) {
          if (ws.user_id === userId) {
            return { rows: [{ id: ws.id }], rowCount: 1 };
          }
        }
        return { rows: [], rowCount: 0 };
      }

      // Check slug uniqueness
      if (text.includes('SELECT id FROM workspaces WHERE slug')) {
        const slug = params?.[0] as string;
        if (workspaces.has(slug)) {
          return { rows: [{ id: workspaces.get(slug)!.id }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }

      // Insert workspace
      if (text.includes('INSERT INTO workspaces')) {
        const userId = params?.[0] as string;
        const slug = params?.[1] as string;
        const schemaName = params?.[2] as string;
        const roleName = params?.[3] as string;
        const id = `ws-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const created_at = new Date().toISOString();
        const ws = { id, user_id: userId, slug, db_schema_name: schemaName, db_role_name: roleName, created_at };
        workspaces.set(slug, ws);
        return { rows: [{ id, slug, created_at }], rowCount: 1 };
      }

      // Delete workspace (rollback)
      if (text.includes('DELETE FROM workspaces WHERE id')) {
        const id = params?.[0] as string;
        for (const [slug, ws] of workspaces.entries()) {
          if (ws.id === id) {
            workspaces.delete(slug);
            break;
          }
        }
        return { rows: [], rowCount: 0 };
      }

      return { rows: [], rowCount: 0 };
    }),
    getClient: jest.fn(async () => ({
      query: jest.fn(),
      release: jest.fn(),
    })),
    closePool: jest.fn(),
    __resetWorkspaces: () => workspaces.clear(),
    __getWorkspaces: () => workspaces,
  };
});

// Mock the databaseService module
const mockCreateSchema = jest.fn();
const mockCreateRole = jest.fn();
const mockDropSchema = jest.fn();
const mockRevokeRole = jest.fn();

jest.mock('../../src/services/databaseService', () => ({
  createSchema: (...args: unknown[]) => mockCreateSchema(...args),
  createRole: (...args: unknown[]) => mockCreateRole(...args),
  dropSchema: (...args: unknown[]) => mockDropSchema(...args),
  revokeRole: (...args: unknown[]) => mockRevokeRole(...args),
}));

const { __resetWorkspaces, __getWorkspaces } = require('../../src/config/database');

import { createWorkspace } from '../../src/services/workspaceService';

// Slug format regex from the workspace service
const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/;

// Generators
const validSlugArb = fc
  .tuple(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
    fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 1, maxLength: 61 }
    ),
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split(''))
  )
  .map(([first, middle, last]) => `${first}${middle}${last}`)
  .filter((s) => s.length >= 3 && s.length <= 63 && SLUG_REGEX.test(s));

const invalidSlugArb = fc.oneof(
  // Too short (1-2 chars)
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 1, maxLength: 2 }),
  // Starts with hyphen
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 2, maxLength: 10 }).map(s => `-${s}`),
  // Ends with hyphen
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 2, maxLength: 10 }).map(s => `${s}-`),
  // Contains uppercase
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 2, maxLength: 8 }).map(s => `${s}A${s}`),
  // Contains special chars
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 2, maxLength: 8 }).map(s => `${s}_${s}`),
  // Too long (>63 chars)
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 64, maxLength: 80 }),
  // Empty string
  fc.constant('')
);

const userIdArb = fc.uuid();

describe('Workspace Property Tests', () => {
  beforeEach(() => {
    __resetWorkspaces();
    jest.clearAllMocks();
    mockCreateSchema.mockResolvedValue(undefined);
    mockCreateRole.mockResolvedValue(undefined);
    mockDropSchema.mockResolvedValue(undefined);
    mockRevokeRole.mockResolvedValue(undefined);
  });

  /**
   * Property 5: Workspace slug format invariant
   * For any workspace created by the system, its slug SHALL be between 3 and 63 characters,
   * match the pattern ^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$, and be unique across all workspaces.
   *
   * **Validates: Requirements 2.2**
   */
  describe('Property 5: Workspace slug format invariant', () => {
    it('accepts valid slugs that match the regex and are 3–63 chars', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, validSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();
          mockCreateSchema.mockResolvedValue(undefined);
          mockCreateRole.mockResolvedValue(undefined);

          const result = await createWorkspace(userId, slug);

          // Verify the returned slug matches the format
          expect(result.slug).toBe(slug);
          expect(result.slug.length).toBeGreaterThanOrEqual(3);
          expect(result.slug.length).toBeLessThanOrEqual(63);
          expect(SLUG_REGEX.test(result.slug)).toBe(true);

          // Verify workspace was created
          expect(result.id).toBeDefined();
          expect(result.created_at).toBeDefined();
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('rejects invalid slugs that do not match the format requirements', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, invalidSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();
          mockCreateSchema.mockResolvedValue(undefined);
          mockCreateRole.mockResolvedValue(undefined);

          await expect(createWorkspace(userId, slug)).rejects.toThrow();

          // Verify no workspace was created
          const workspaces = __getWorkspaces();
          expect(workspaces.size).toBe(0);
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('ensures slug uniqueness — duplicate slugs are rejected', async () => {
      await fc.assert(
        fc.asyncProperty(
          userIdArb,
          userIdArb,
          validSlugArb,
          async (userId1, userId2, slug) => {
            // Ensure different users
            fc.pre(userId1 !== userId2);

            __resetWorkspaces();
            jest.clearAllMocks();
            mockCreateSchema.mockResolvedValue(undefined);
            mockCreateRole.mockResolvedValue(undefined);

            // First workspace creation should succeed
            const result = await createWorkspace(userId1, slug);
            expect(result.slug).toBe(slug);

            // Second workspace with same slug should be rejected (slug conflict)
            await expect(createWorkspace(userId2, slug)).rejects.toThrow();
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 6: Workspace creation rollback on failure
   * For any failure injected at any step of workspace creation (DB schema creation,
   * role creation, record insertion), after the error is returned, no workspace record,
   * database schema, or role associated with that request SHALL exist in the system.
   *
   * **Validates: Requirements 2.4**
   */
  describe('Property 6: Workspace creation rollback on failure', () => {
    it('rolls back when schema creation fails — no orphaned records exist', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, validSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();
          mockCreateSchema.mockRejectedValue(new Error('Schema creation failed'));
          mockCreateRole.mockResolvedValue(undefined);
          mockDropSchema.mockResolvedValue(undefined);
          mockRevokeRole.mockResolvedValue(undefined);

          await expect(createWorkspace(userId, slug)).rejects.toThrow('Schema creation failed');

          // Verify no workspace record remains
          const workspaces = __getWorkspaces();
          expect(workspaces.size).toBe(0);

          // Schema was never successfully created, so dropSchema should not have been called for rollback
          // (since schemaCreated = false in the service)
          expect(mockDropSchema).not.toHaveBeenCalled();
          // Role was never created
          expect(mockRevokeRole).not.toHaveBeenCalled();
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('rolls back when role creation fails — no orphaned schema or records exist', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, validSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();
          mockCreateSchema.mockResolvedValue(undefined);
          mockCreateRole.mockRejectedValue(new Error('Role creation failed'));
          mockDropSchema.mockResolvedValue(undefined);
          mockRevokeRole.mockResolvedValue(undefined);

          await expect(createWorkspace(userId, slug)).rejects.toThrow('Role creation failed');

          // Verify no workspace record remains
          const workspaces = __getWorkspaces();
          expect(workspaces.size).toBe(0);

          // Schema was created then should be rolled back
          expect(mockCreateSchema).toHaveBeenCalledTimes(1);
          expect(mockDropSchema).toHaveBeenCalledTimes(1);

          // Role was never successfully created, so revokeRole should not be needed
          // (since roleCreated = false in the service)
          expect(mockRevokeRole).not.toHaveBeenCalled();
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('rolls back all resources when a post-creation step fails', async () => {
      // Simulate: record inserted, schema created, role creation fails
      // Then verify: record deleted, schema dropped, no role to revoke
      await fc.assert(
        fc.asyncProperty(userIdArb, validSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();

          const schemaName = `ws_${slug.replace(/-/g, '_')}`;
          const roleName = `role_ws_${slug.replace(/-/g, '_')}`;

          mockCreateSchema.mockResolvedValue(undefined);
          mockCreateRole.mockRejectedValue(new Error('Role creation failed'));
          mockDropSchema.mockResolvedValue(undefined);
          mockRevokeRole.mockResolvedValue(undefined);

          await expect(createWorkspace(userId, slug)).rejects.toThrow();

          // Verify cleanup happened correctly
          const workspaces = __getWorkspaces();
          expect(workspaces.size).toBe(0);

          // Verify schema was dropped during rollback
          expect(mockDropSchema).toHaveBeenCalledWith(schemaName);
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('no orphaned resources remain even if rollback operations partially fail', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, validSlugArb, async (userId, slug) => {
          __resetWorkspaces();
          jest.clearAllMocks();

          // Simulate: schema created, role fails, and then dropSchema also fails during rollback
          mockCreateSchema.mockResolvedValue(undefined);
          mockCreateRole.mockRejectedValue(new Error('Role creation failed'));
          mockDropSchema.mockRejectedValue(new Error('Rollback drop schema failed'));
          mockRevokeRole.mockResolvedValue(undefined);

          // The original error should still be thrown
          await expect(createWorkspace(userId, slug)).rejects.toThrow('Role creation failed');

          // Even though rollback partially failed, the workspace record should still be cleaned up
          // (the service tries to delete the record regardless)
          const workspaces = __getWorkspaces();
          expect(workspaces.size).toBe(0);

          // dropSchema was attempted (even though it failed)
          expect(mockDropSchema).toHaveBeenCalledTimes(1);
        }),
        { numRuns: 100 }
      );
    }, 30000);
  });
});
