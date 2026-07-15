import { createWorkspace } from '../../../src/services/workspaceService';
import * as database from '../../../src/config/database';
import * as databaseService from '../../../src/services/databaseService';

// Mock the database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock the databaseService module
jest.mock('../../../src/services/databaseService', () => ({
  createSchema: jest.fn(),
  createRole: jest.fn(),
  dropSchema: jest.fn(),
  revokeRole: jest.fn(),
}));

const mockQuery = database.query as jest.MockedFunction<typeof database.query>;
const mockCreateSchema = databaseService.createSchema as jest.MockedFunction<typeof databaseService.createSchema>;
const mockCreateRole = databaseService.createRole as jest.MockedFunction<typeof databaseService.createRole>;
const mockDropSchema = databaseService.dropSchema as jest.MockedFunction<typeof databaseService.dropSchema>;
const mockRevokeRole = databaseService.revokeRole as jest.MockedFunction<typeof databaseService.revokeRole>;

describe('workspaceService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createWorkspace', () => {
    const userId = 'user-123';
    const validSlug = 'my-workspace';

    describe('slug validation', () => {
      it('should reject empty slug', async () => {
        await expect(createWorkspace(userId, '')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
          message: 'Slug is required',
        });
      });

      it('should reject slug shorter than 3 characters', async () => {
        await expect(createWorkspace(userId, 'ab')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
          message: 'Slug must be between 3 and 63 characters',
        });
      });

      it('should reject slug longer than 63 characters', async () => {
        const longSlug = 'a'.repeat(64);
        await expect(createWorkspace(userId, longSlug)).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
          message: 'Slug must be between 3 and 63 characters',
        });
      });

      it('should reject slug starting with hyphen', async () => {
        await expect(createWorkspace(userId, '-myworkspace')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
        });
      });

      it('should reject slug ending with hyphen', async () => {
        await expect(createWorkspace(userId, 'myworkspace-')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
        });
      });

      it('should reject slug with uppercase characters', async () => {
        await expect(createWorkspace(userId, 'MyWorkspace')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
        });
      });

      it('should reject slug with special characters', async () => {
        await expect(createWorkspace(userId, 'my_workspace')).rejects.toMatchObject({
          code: 'VALIDATION_ERROR',
        });
      });

      it('should accept valid 3-character slug', async () => {
        mockQuery
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // no existing workspace
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // slug not taken
          .mockResolvedValueOnce({
            rows: [{ id: 'ws-1', slug: 'abc', created_at: '2024-01-01' }],
            rowCount: 1,
          } as any);
        mockCreateSchema.mockResolvedValueOnce(undefined);
        mockCreateRole.mockResolvedValueOnce(undefined);

        const result = await createWorkspace(userId, 'abc');
        expect(result.slug).toBe('abc');
      });
    });

    describe('one-workspace-per-user limit', () => {
      it('should reject if user already has a workspace', async () => {
        mockQuery.mockResolvedValueOnce({
          rows: [{ id: 'existing-ws' }],
          rowCount: 1,
        } as any);

        await expect(createWorkspace(userId, validSlug)).rejects.toMatchObject({
          code: 'CONFLICT',
          message: 'User already has a workspace',
        });
      });
    });

    describe('slug uniqueness', () => {
      it('should reject duplicate slug', async () => {
        mockQuery
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // no existing workspace for user
          .mockResolvedValueOnce({ rows: [{ id: 'other-ws' }], rowCount: 1 } as any); // slug already taken

        await expect(createWorkspace(userId, validSlug)).rejects.toMatchObject({
          code: 'CONFLICT',
          message: 'Workspace slug already taken',
        });
      });
    });

    describe('successful creation', () => {
      it('should create workspace, schema, and role', async () => {
        const createdAt = '2024-01-01T00:00:00.000Z';
        mockQuery
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // no existing workspace
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // slug not taken
          .mockResolvedValueOnce({
            rows: [{ id: 'ws-new', slug: validSlug, created_at: createdAt }],
            rowCount: 1,
          } as any); // insert
        mockCreateSchema.mockResolvedValueOnce(undefined);
        mockCreateRole.mockResolvedValueOnce(undefined);

        const result = await createWorkspace(userId, validSlug);

        expect(result).toEqual({
          id: 'ws-new',
          slug: validSlug,
          created_at: createdAt,
        });

        // Verify schema and role creation were called correctly
        expect(mockCreateSchema).toHaveBeenCalledWith(`ws_${validSlug.replace(/-/g, '_')}`);
        expect(mockCreateRole).toHaveBeenCalledWith(`role_ws_${validSlug.replace(/-/g, '_')}`, `ws_${validSlug.replace(/-/g, '_')}`);
      });
    });

    describe('compensating rollback', () => {
      it('should rollback record if schema creation fails', async () => {
        mockQuery
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
          .mockResolvedValueOnce({
            rows: [{ id: 'ws-fail', slug: validSlug, created_at: '2024-01-01' }],
            rowCount: 1,
          } as any)
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // DELETE rollback

        mockCreateSchema.mockRejectedValueOnce(new Error('Schema creation failed'));

        await expect(createWorkspace(userId, validSlug)).rejects.toThrow('Schema creation failed');

        // Verify rollback: record should be deleted
        expect(mockQuery).toHaveBeenCalledWith('DELETE FROM workspaces WHERE id = $1', ['ws-fail']);
        // Schema wasn't created, so no drop needed
        expect(mockDropSchema).not.toHaveBeenCalled();
        expect(mockRevokeRole).not.toHaveBeenCalled();
      });

      it('should rollback record and schema if role creation fails', async () => {
        const expectedSchemaName = `ws_${validSlug.replace(/-/g, '_')}`;
        mockQuery
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
          .mockResolvedValueOnce({
            rows: [{ id: 'ws-fail2', slug: validSlug, created_at: '2024-01-01' }],
            rowCount: 1,
          } as any)
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // DELETE rollback

        mockCreateSchema.mockResolvedValueOnce(undefined);
        mockCreateRole.mockRejectedValueOnce(new Error('Role creation failed'));
        mockDropSchema.mockResolvedValueOnce(undefined);

        await expect(createWorkspace(userId, validSlug)).rejects.toThrow('Role creation failed');

        // Verify rollback: schema should be dropped, record should be deleted
        expect(mockDropSchema).toHaveBeenCalledWith(expectedSchemaName);
        expect(mockQuery).toHaveBeenCalledWith('DELETE FROM workspaces WHERE id = $1', ['ws-fail2']);
        // Role wasn't fully created, so no revoke needed
        expect(mockRevokeRole).not.toHaveBeenCalled();
      });
    });
  });
});
