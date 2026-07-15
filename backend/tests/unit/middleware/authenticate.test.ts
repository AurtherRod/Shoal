import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { authenticate } from '../../../src/middleware/authenticate';
import { AppError } from '../../../src/utils/errors';

// Mock env module
jest.mock('../../../src/config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret-key-for-jwt-testing',
  },
}));

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    path: '/api/protected',
    headers: {},
    ...overrides,
  } as Request;
}

function createMockResponse(): Response {
  return {} as Response;
}

describe('authenticate middleware', () => {
  let mockNext: jest.MockedFunction<NextFunction>;

  beforeEach(() => {
    mockNext = jest.fn();
  });

  describe('public paths', () => {
    it('should skip auth for /api/auth/register', () => {
      const req = createMockRequest({ path: '/api/auth/register' });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should skip auth for /api/auth/login', () => {
      const req = createMockRequest({ path: '/api/auth/login' });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should skip auth for /api/health', () => {
      const req = createMockRequest({ path: '/api/health' });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
    });
  });

  describe('missing or malformed tokens', () => {
    it('should return UnauthorizedError when no Authorization header', () => {
      const req = createMockRequest();
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Missing authorization token');
    });

    it('should return UnauthorizedError when Authorization header does not start with Bearer', () => {
      const req = createMockRequest({
        headers: { authorization: 'Basic abc123' } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Invalid authorization format');
    });

    it('should return UnauthorizedError when Bearer token is empty', () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer ' } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Missing authorization token');
    });

    it('should return UnauthorizedError for garbage/malformed token', () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer not.a.valid.jwt' } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Invalid token');
    });
  });

  describe('expired tokens', () => {
    it('should return UnauthorizedError for expired token', () => {
      const token = jwt.sign({ userId: 'user-123' }, 'test-secret-key-for-jwt-testing', {
        algorithm: 'HS256',
        expiresIn: '-1h', // expired 1 hour ago
      });

      const req = createMockRequest({
        headers: { authorization: `Bearer ${token}` } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Token has expired');
    });
  });

  describe('invalid tokens', () => {
    it('should return UnauthorizedError for token signed with wrong secret', () => {
      const token = jwt.sign({ userId: 'user-123' }, 'wrong-secret', {
        algorithm: 'HS256',
        expiresIn: '24h',
      });

      const req = createMockRequest({
        headers: { authorization: `Bearer ${token}` } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Invalid token');
    });

    it('should return UnauthorizedError for token without userId in payload', () => {
      const token = jwt.sign({ sub: 'user-123' }, 'test-secret-key-for-jwt-testing', {
        algorithm: 'HS256',
        expiresIn: '24h',
      });

      const req = createMockRequest({
        headers: { authorization: `Bearer ${token}` } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledTimes(1);
      const error = mockNext.mock.calls[0][0] as unknown as AppError;
      expect(error).toBeInstanceOf(AppError); expect(error.code).toBe('UNAUTHORIZED');
      expect(error.message).toBe('Invalid token payload');
    });
  });

  describe('valid tokens', () => {
    it('should attach userId to request and call next() for valid token', () => {
      const token = jwt.sign({ userId: 'user-456' }, 'test-secret-key-for-jwt-testing', {
        algorithm: 'HS256',
        expiresIn: '24h',
      });

      const req = createMockRequest({
        headers: { authorization: `Bearer ${token}` } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(req.userId).toBe('user-456');
    });

    it('should work with a freshly signed token', () => {
      const userId = 'abc-def-ghi-123';
      const token = jwt.sign({ userId }, 'test-secret-key-for-jwt-testing', {
        algorithm: 'HS256',
        expiresIn: '24h',
      });

      const req = createMockRequest({
        headers: { authorization: `Bearer ${token}` } as any,
      });
      authenticate(req, createMockResponse(), mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(req.userId).toBe(userId);
    });
  });
});
