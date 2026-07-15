import {
  createSchema,
  createRole,
  dropSchema,
  revokeRole,
  createAppTables,
  dropAppTables,
} from '../../../src/services/databaseService';
import { AppError } from '../../../src/utils/errors';

// Mock the database module
const mockQuery = jest.fn();
const mockRelease = jest.fn();
const mockClient = {
  query: mockQuery,
  release: mockRelease,
};

jest.mock('../../../src/config/database', () => ({
  getClient: jest.fn(() => Promise.resolve(mockClient)),
}));

describe('databaseService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
  });

  describe('createSchema', () => {
    it('should create a schema with a valid name', async () => {
      await createSchema('ws_my_workspace');

      expect(mockQuery).toHaveBeenCalledWith('CREATE SCHEMA "ws_my_workspace"');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject invalid schema names with special characters', async () => {
      await expect(createSchema('ws-bad-name')).rejects.toThrow('Invalid schema name');
    });

    it('should reject empty schema name', async () => {
      await expect(createSchema('')).rejects.toThrow('Invalid schema name');
    });

    it('should reject schema names starting with a digit', async () => {
      await expect(createSchema('1invalid')).rejects.toThrow('Invalid schema name');
    });

    it('should reject schema names longer than 63 characters', async () => {
      const longName = 'a'.repeat(64);
      await expect(createSchema(longName)).rejects.toThrow('Invalid schema name');
    });

    it('should throw DATABASE_ERROR code on database failure', async () => {
      mockQuery.mockRejectedValue(new Error('relation already exists'));

      try {
        await createSchema('ws_test');
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('DATABASE_ERROR');
        expect((error as AppError).message).toContain('Failed to create schema');
      }
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should always release the client, even on error', async () => {
      mockQuery.mockRejectedValue(new Error('connection lost'));

      await expect(createSchema('ws_test')).rejects.toThrow();
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('createRole', () => {
    it('should create a role with correct privileges and connection limit', async () => {
      await createRole('ws_test_role', 'ws_test');

      expect(mockQuery).toHaveBeenCalledWith(
        'CREATE ROLE "ws_test_role" LOGIN CONNECTION LIMIT 10'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'GRANT USAGE, CREATE ON SCHEMA "ws_test" TO "ws_test_role"'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA "ws_test" TO "ws_test_role"'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA "ws_test" GRANT ALL PRIVILEGES ON TABLES TO "ws_test_role"'
      );
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject invalid role names', async () => {
      await expect(createRole('bad-role', 'ws_test')).rejects.toThrow('Invalid role name');
    });

    it('should reject invalid schema names', async () => {
      await expect(createRole('ws_test_role', 'bad-schema')).rejects.toThrow('Invalid schema name');
    });

    it('should throw DATABASE_ERROR code on database failure', async () => {
      mockQuery.mockRejectedValue(new Error('role already exists'));

      try {
        await createRole('ws_test_role', 'ws_test');
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('DATABASE_ERROR');
        expect((error as AppError).message).toContain('Failed to create role');
      }
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should always release the client on failure', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] }) // CREATE ROLE succeeds
        .mockRejectedValue(new Error('grant failed')); // GRANT fails

      await expect(createRole('ws_test_role', 'ws_test')).rejects.toThrow();
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('dropSchema', () => {
    it('should drop schema with CASCADE', async () => {
      await dropSchema('ws_test');

      expect(mockQuery).toHaveBeenCalledWith('DROP SCHEMA IF EXISTS "ws_test" CASCADE');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject invalid schema names', async () => {
      await expect(dropSchema('DROP TABLE;')).rejects.toThrow('Invalid schema name');
    });

    it('should throw DATABASE_ERROR code on database failure', async () => {
      mockQuery.mockRejectedValue(new Error('permission denied'));

      try {
        await dropSchema('ws_test');
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('DATABASE_ERROR');
        expect((error as AppError).message).toContain('Failed to drop schema');
      }
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('revokeRole', () => {
    it('should revoke privileges and drop the role', async () => {
      await revokeRole('ws_test_role');

      expect(mockQuery).toHaveBeenCalledWith(
        'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM "ws_test_role"'
      );
      expect(mockQuery).toHaveBeenCalledWith('DROP ROLE IF EXISTS "ws_test_role"');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject invalid role names', async () => {
      await expect(revokeRole('bad-role!')).rejects.toThrow('Invalid role name');
    });

    it('should throw DATABASE_ERROR code on database failure', async () => {
      mockQuery.mockRejectedValue(new Error('role does not exist'));

      try {
        await revokeRole('ws_test_role');
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('DATABASE_ERROR');
        expect((error as AppError).message).toContain('Failed to revoke role');
      }
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('createAppTables', () => {
    it('should create Twenty CRM tables within a transaction', async () => {
      await createAppTables('ws_test', 'twenty');

      expect(mockQuery).toHaveBeenCalledWith('BEGIN');
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."twenty_contacts"')
      );
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."twenty_companies"')
      );
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."twenty_deals"')
      );
      expect(mockQuery).toHaveBeenCalledWith('COMMIT');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should create Chatwoot tables within a transaction', async () => {
      await createAppTables('ws_test', 'chatwoot');

      expect(mockQuery).toHaveBeenCalledWith('BEGIN');
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."chatwoot_conversations"')
      );
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."chatwoot_messages"')
      );
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."chatwoot_contacts"')
      );
      expect(mockQuery).toHaveBeenCalledWith('COMMIT');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should rollback on failure during table creation', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] }) // BEGIN
        .mockResolvedValueOnce({ rows: [] }) // first CREATE TABLE
        .mockRejectedValueOnce(new Error('syntax error')); // second CREATE TABLE fails

      await expect(createAppTables('ws_test', 'twenty')).rejects.toThrow('Failed to create app tables');

      // Verify ROLLBACK was called
      expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject unknown app names', async () => {
      await expect(createAppTables('ws_test', 'unknown_app')).rejects.toThrow('Unknown app name');
    });

    it('should reject invalid schema names', async () => {
      await expect(createAppTables('bad-schema', 'twenty')).rejects.toThrow('Invalid schema name');
    });

    it('should handle case-insensitive app names', async () => {
      await createAppTables('ws_test', 'Twenty');

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('"ws_test"."twenty_contacts"')
      );
    });
  });

  describe('dropAppTables', () => {
    it('should drop Twenty CRM tables', async () => {
      await dropAppTables('ws_test', 'twenty');

      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."twenty_contacts" CASCADE'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."twenty_companies" CASCADE'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."twenty_deals" CASCADE'
      );
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should drop Chatwoot tables', async () => {
      await dropAppTables('ws_test', 'chatwoot');

      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."chatwoot_conversations" CASCADE'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."chatwoot_messages" CASCADE'
      );
      expect(mockQuery).toHaveBeenCalledWith(
        'DROP TABLE IF EXISTS "ws_test"."chatwoot_contacts" CASCADE'
      );
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should reject unknown app names', async () => {
      await expect(dropAppTables('ws_test', 'unknown_app')).rejects.toThrow('Unknown app name');
    });

    it('should reject invalid schema names', async () => {
      await expect(dropAppTables('bad-schema', 'twenty')).rejects.toThrow('Invalid schema name');
    });

    it('should throw DATABASE_ERROR code on database failure', async () => {
      mockQuery.mockRejectedValue(new Error('permission denied'));

      try {
        await dropAppTables('ws_test', 'twenty');
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('DATABASE_ERROR');
        expect((error as AppError).message).toContain('Failed to drop app tables');
      }
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('identifier validation', () => {
    it('should accept valid identifiers', async () => {
      // These should not throw validation errors
      await createSchema('ws_test');
      await createSchema('_private');
      await createSchema('a');
      await createSchema('ws_123_test');

      expect(mockQuery).toHaveBeenCalledTimes(4);
    });

    it('should reject identifiers with SQL injection attempts', async () => {
      await expect(createSchema('test; DROP TABLE users;--')).rejects.toThrow('Invalid schema name');
      await expect(createSchema("test' OR '1'='1")).rejects.toThrow('Invalid schema name');
    });

    it('should reject identifiers with double quotes', async () => {
      await expect(createSchema('test"name')).rejects.toThrow('Invalid schema name');
    });
  });
});
