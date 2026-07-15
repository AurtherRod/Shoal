// Set env vars before any imports
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/testdb';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing';
process.env.NODE_ENV = 'test';

import request from 'supertest';
import app from '../../../src/app';
import * as database from '../../../src/config/database';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// Mock the database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
  pool: { on: jest.fn() },
}));

const mockQuery = database.query as jest.MockedFunction<typeof database.query>;

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('successful registration', () => {
    it('should register a new user and return a JWT token', async () => {
      const userId = '550e8400-e29b-41d4-a716-446655440000';
      const userEmail = 'test@example.com';

      // Mock: no existing user
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      } as any);

      // Mock: insert user
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: userId, email: userEmail }],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: userEmail, password: 'password123' });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('token');
      expect(res.body.user).toHaveProperty('id', userId);
      expect(res.body.user).toHaveProperty('email', userEmail);

      // Verify the token is valid
      const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET!) as any;
      expect(decoded.userId).toBe(userId);
      expect(decoded.exp - decoded.iat).toBe(86400); // 24h in seconds
    });

    it('should store the email in lowercase', async () => {
      const userId = '550e8400-e29b-41d4-a716-446655440001';

      mockQuery.mockResolvedValueOnce({ rows: [], command: 'SELECT', rowCount: 0, oid: 0, fields: [] } as any);
      mockQuery.mockResolvedValueOnce({ rows: [{ id: userId, email: 'test@example.com' }], command: 'INSERT', rowCount: 1, oid: 0, fields: [] } as any);

      await request(app)
        .post('/api/auth/register')
        .send({ email: 'Test@EXAMPLE.com', password: 'password123' });

      // Check that the email was lowercased in the SELECT query
      expect(mockQuery).toHaveBeenCalledWith(
        'SELECT id FROM users WHERE email = $1',
        ['test@example.com']
      );

      // Check that the email was lowercased in the INSERT query
      const insertCall = mockQuery.mock.calls[1];
      expect(insertCall[1]![0]).toBe('test@example.com');
    });

    it('should hash the password with bcrypt cost factor 12', async () => {
      const userId = '550e8400-e29b-41d4-a716-446655440002';

      mockQuery.mockResolvedValueOnce({ rows: [], command: 'SELECT', rowCount: 0, oid: 0, fields: [] } as any);
      mockQuery.mockResolvedValueOnce({ rows: [{ id: userId, email: 'hash@example.com' }], command: 'INSERT', rowCount: 1, oid: 0, fields: [] } as any);

      await request(app)
        .post('/api/auth/register')
        .send({ email: 'hash@example.com', password: 'password123' });

      // Verify the password was hashed (second query param is the hash)
      const insertCall = mockQuery.mock.calls[1];
      const storedHash = insertCall[1]![1] as string;

      // bcrypt hash should start with $2b$ and have cost factor 12
      expect(storedHash).toMatch(/^\$2[aby]\$12\$/);
      // Verify it matches the original password
      const isMatch = await bcrypt.compare('password123', storedHash);
      expect(isMatch).toBe(true);
    });
  });

  describe('validation errors', () => {
    it('should return 400 for invalid email format', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'not-an-email', password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('email');
    });

    it('should return 400 for empty email', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: '', password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for missing email', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for password shorter than 8 characters', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'test@example.com', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('8 characters');
    });

    it('should return 400 for empty password', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'test@example.com', password: '' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for missing password', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'test@example.com' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('duplicate email', () => {
    it('should return 409 for duplicate email', async () => {
      // Mock: existing user found
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'existing-user-id' }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'duplicate@example.com', password: 'password123' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
      expect(res.body.error.message).toContain('already registered');
    });
  });
});
