import { login } from '../../../src/services/authService';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// Mock dependencies
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

jest.mock('../../../src/config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret-key-for-testing',
    NODE_ENV: 'test',
  },
}));

import { query } from '../../../src/config/database';

const mockQuery = query as jest.MockedFunction<typeof query>;

describe('authService.login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return a valid JWT and user info for correct credentials', async () => {
    const passwordHash = await bcrypt.hash('validpass123', 12);
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-uuid-123', email: 'test@example.com', password_hash: passwordHash }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    const result = await login('test@example.com', 'validpass123');

    expect(result.token).toBeDefined();
    expect(result.user.id).toBe('user-uuid-123');
    expect(result.user.email).toBe('test@example.com');

    // Verify JWT structure
    const decoded = jwt.verify(result.token, 'test-secret-key-for-testing') as any;
    expect(decoded.userId).toBe('user-uuid-123');
    expect(decoded.exp - decoded.iat).toBe(86400); // 24h
  });

  it('should throw UnauthorizedError when email does not exist', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    await expect(login('nonexistent@example.com', 'somepassword'))
      .rejects.toThrow('Invalid email or password');
  });

  it('should throw UnauthorizedError when password is wrong', async () => {
    const passwordHash = await bcrypt.hash('correctpassword', 12);
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-uuid-123', email: 'test@example.com', password_hash: passwordHash }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    await expect(login('test@example.com', 'wrongpassword'))
      .rejects.toThrow('Invalid email or password');
  });

  it('should throw UnauthorizedError with generic message for wrong email', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    try {
      await login('wrong@example.com', 'somepassword');
      fail('Expected error');
    } catch (err: any) {
      expect(err.message).toBe('Invalid email or password');
      expect(err.code).toBe('UNAUTHORIZED');
      expect(err.statusCode).toBe(401);
    }
  });

  it('should throw UnauthorizedError with generic message for wrong password', async () => {
    const passwordHash = await bcrypt.hash('correctpassword', 12);
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-uuid-123', email: 'test@example.com', password_hash: passwordHash }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    try {
      await login('test@example.com', 'wrongpassword');
      fail('Expected error');
    } catch (err: any) {
      expect(err.message).toBe('Invalid email or password');
      expect(err.code).toBe('UNAUTHORIZED');
      expect(err.statusCode).toBe(401);
    }
  });

  it('should throw UnauthorizedError when email is empty', async () => {
    await expect(login('', 'somepassword'))
      .rejects.toThrow('Invalid email or password');
  });

  it('should throw UnauthorizedError when password is empty', async () => {
    await expect(login('test@example.com', ''))
      .rejects.toThrow('Invalid email or password');
  });

  it('should normalize email to lowercase before querying', async () => {
    const passwordHash = await bcrypt.hash('validpass123', 12);
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-uuid-123', email: 'test@example.com', password_hash: passwordHash }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    await login('Test@Example.COM', 'validpass123');

    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT id, email, password_hash FROM users WHERE email = $1',
      ['test@example.com']
    );
  }, 15000);

  it('should return same error message regardless of whether email or password is wrong', async () => {
    // Wrong email case
    mockQuery.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    let errorWrongEmail: any;
    try {
      await login('wrong@example.com', 'anypassword');
    } catch (err) {
      errorWrongEmail = err;
    }

    // Wrong password case
    const passwordHash = await bcrypt.hash('correctpassword', 12);
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-uuid-123', email: 'test@example.com', password_hash: passwordHash }],
      rowCount: 1,
      command: 'SELECT',
      oid: 0,
      fields: [],
    } as any);

    let errorWrongPassword: any;
    try {
      await login('test@example.com', 'wrongpassword');
    } catch (err) {
      errorWrongPassword = err;
    }

    // Both should have identical error structure
    expect(errorWrongEmail.message).toBe(errorWrongPassword.message);
    expect(errorWrongEmail.code).toBe(errorWrongPassword.code);
    expect(errorWrongEmail.statusCode).toBe(errorWrongPassword.statusCode);
  });
});
