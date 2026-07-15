import { Request, Response, NextFunction } from 'express';
import { workspaceOwnership } from '../../../src/middleware/workspaceOwnership';
import { AppError } from '../../../src/utils/errors';

// Mock the database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

import { query } from '../../../src/config/database';
const mockQuery = query as jest.MockedFunction<typeof query>;

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    params: {},
    headers: {},
    ...overrides,
  } as unknown as Request;
}

function createMockResponse(): Response {
  return {} as Response;
}

describe('workspaceOwnership middleware', () => {
  let mockNext: jest.MockedFunction<NextFunction>;

  beforeEach(() => {
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  describe('missing prerequisites', () => {
    it('should return ForbiddenError when userId is not set on request', async () => {
      const req = createMockRequest({
        params: { wsId: 'ws-123' },
      });

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError);
      expect(error.code).toBe('FORBIDDEN');
      expect(error.message).toBe('Authentication required');
    });

    it('should return NotFoundError when wsId param is not present', async () => {
      const req = createMockRequest({
        params: {},
      });
      req.userId = 'user-123';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError);
      expect(error.code).toBe('NOT_FOUND');
      expect(error.message).toBe('Workspace ID is required');
    });
  });

  describe('workspace not found', () => {
    it('should return NotFoundError when workspace does not exist in database', async () => {
      mockQuery.mockResolvedValue({
        rows: [],
        rowCount: 0,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      const req = createMockRequest({
        params: { wsId: 'non-existent-ws' },
      });
      req.userId = 'user-123';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockQuery).toHaveBeenCalledWith(
        'SELECT id, user_id, slug, db_schema_name, db_role_name, created_at, updated_at FROM workspaces WHERE id = $1',
        ['non-existent-ws']
      );
      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError);
      expect(error.code).toBe('NOT_FOUND');
      expect(error.message).toBe('Workspace not found');
    });
  });

  describe('ownership check', () => {
    it('should return ForbiddenError when user does not own the workspace', async () => {
      mockQuery.mockResolvedValue({
        rows: [{
          id: 'ws-456',
          user_id: 'other-user-789',
          slug: 'other-workspace',
          db_schema_name: 'ws_other_workspace',
          db_role_name: 'role_other_workspace',
          created_at: new Date('2024-01-01'),
          updated_at: new Date('2024-01-01'),
        }],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      const req = createMockRequest({
        params: { wsId: 'ws-456' },
      });
      req.userId = 'user-123';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError);
      expect(error.code).toBe('FORBIDDEN');
      expect(error.message).toBe('You do not have access to this workspace');
    });
  });

  describe('successful ownership verification', () => {
    it('should attach workspace to request and call next() when user owns workspace', async () => {
      const workspaceData = {
        id: 'ws-456',
        user_id: 'user-123',
        slug: 'my-workspace',
        db_schema_name: 'ws_my_workspace',
        db_role_name: 'role_my_workspace',
        created_at: new Date('2024-01-15'),
        updated_at: new Date('2024-01-15'),
      };

      mockQuery.mockResolvedValue({
        rows: [workspaceData],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      const req = createMockRequest({
        params: { wsId: 'ws-456' },
      });
      req.userId = 'user-123';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(req.workspace).toEqual({
        id: 'ws-456',
        user_id: 'user-123',
        slug: 'my-workspace',
        db_schema_name: 'ws_my_workspace',
        db_role_name: 'role_my_workspace',
        created_at: new Date('2024-01-15'),
        updated_at: new Date('2024-01-15'),
      });
    });

    it('should query the database with the correct workspace ID', async () => {
      const workspaceData = {
        id: 'abc-def-ghi',
        user_id: 'user-xyz',
        slug: 'test-slug',
        db_schema_name: 'ws_test_slug',
        db_role_name: 'role_test_slug',
        created_at: new Date(),
        updated_at: new Date(),
      };

      mockQuery.mockResolvedValue({
        rows: [workspaceData],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      const req = createMockRequest({
        params: { wsId: 'abc-def-ghi' },
      });
      req.userId = 'user-xyz';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockQuery).toHaveBeenCalledWith(
        'SELECT id, user_id, slug, db_schema_name, db_role_name, created_at, updated_at FROM workspaces WHERE id = $1',
        ['abc-def-ghi']
      );
    });
  });

  describe('database errors', () => {
    it('should pass database errors to next()', async () => {
      const dbError = new Error('Connection refused');
      mockQuery.mockRejectedValue(dbError);

      const req = createMockRequest({
        params: { wsId: 'ws-456' },
      });
      req.userId = 'user-123';

      await workspaceOwnership(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(mockNext).toHaveBeenCalledWith(dbError);
    });
  });
});
