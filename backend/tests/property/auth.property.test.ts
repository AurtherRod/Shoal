import fc from 'fast-check';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import express from 'express';
import { authenticate } from '../../src/middleware/authenticate';
import { errorHandler } from '../../src/middleware/errorHandler';

/**
 * Property-based tests for Authentication system.
 * Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6
 */

// Mock bcrypt to avoid slow hashing in property tests
jest.mock('bcrypt', () => ({
  hash: jest.fn(async (password: string, _cost: number) => `hashed_${password}`),
  compare: jest.fn(async (password: string, hash: string) => hash === `hashed_${password}`),
}));

// Mock the database module
jest.mock('../../src/config/database', () => {
  const users: Map<string, { id: string; email: string; password_hash: string }> = new Map();

  return {
    pool: { query: jest.fn(), on: jest.fn(), end: jest.fn() },
    query: jest.fn(async (text: string, params?: unknown[]) => {
      if (text.includes('SELECT id FROM users WHERE email')) {
        const email = (params?.[0] as string)?.toLowerCase();
        const user = users.get(email);
        if (user) {
          return { rows: [{ id: user.id }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }

      if (text.includes('SELECT id, email, password_hash FROM users WHERE email')) {
        const email = (params?.[0] as string)?.toLowerCase();
        const user = users.get(email);
        if (user) {
          return { rows: [user], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }

      if (text.includes('INSERT INTO users')) {
        const email = (params?.[0] as string)?.toLowerCase();
        const passwordHash = params?.[1] as string;
        const id = `user-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const user = { id, email, password_hash: passwordHash };
        users.set(email, user);
        return { rows: [{ id, email }], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    }),
    getClient: jest.fn(),
    closePool: jest.fn(),
    __resetUsers: () => users.clear(),
    __getUsers: () => users,
  };
});

const { __resetUsers } = require('../../src/config/database');

// Import app after mocks are set up
import app from '../../src/app';

// Arbitrary generators
const validEmailArb = fc.tuple(
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 3, maxLength: 12 }),
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 2, maxLength: 8 }),
  fc.constantFrom('com', 'org', 'net', 'io', 'dev')
).map(([local, domain, tld]) => `${local}@${domain}.${tld}`);

const validPasswordArb = fc.string({ minLength: 8, maxLength: 64 }).filter(s => s.length >= 8);

const invalidEmailArb = fc.oneof(
  // Missing @ symbol
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')), { minLength: 3, maxLength: 15 }),
  // Missing domain after @
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')), { minLength: 2, maxLength: 10 }).map(s => `${s}@`),
  // Missing local part before @
  fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')), { minLength: 2, maxLength: 10 }).map(s => `@${s}`),
  // Empty string
  fc.constant('')
);

const shortPasswordArb = fc.string({ minLength: 0, maxLength: 7 });

describe('Auth Property Tests', () => {
  beforeEach(() => {
    __resetUsers();
  });

  /**
   * Property 1: Auth round-trip produces valid JWT
   * Generate random valid emails and passwords ≥8 chars, verify registration→login
   * returns JWT with correct `exp` (24h) and matching `userId`.
   *
   * **Validates: Requirements 1.1, 1.2**
   */
  describe('Property 1: Auth round-trip produces valid JWT', () => {
    it('registration followed by login returns JWT with correct exp (24h) and matching userId', async () => {
      await fc.assert(
        fc.asyncProperty(validEmailArb, validPasswordArb, async (email, password) => {
          __resetUsers();

          // Register
          const registerRes = await request(app)
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);

          expect(registerRes.body.token).toBeDefined();
          expect(registerRes.body.user.email).toBe(email.toLowerCase());

          // Decode registration token
          const regDecoded = jwt.decode(registerRes.body.token) as { userId: string; exp: number; iat: number };
          expect(regDecoded).not.toBeNull();
          expect(regDecoded.userId).toBe(registerRes.body.user.id);
          // Verify 24h expiry
          const regExpiryDiff = regDecoded.exp - regDecoded.iat;
          expect(regExpiryDiff).toBe(86400); // 24 hours in seconds

          // Login with same credentials
          const loginRes = await request(app)
            .post('/api/auth/login')
            .send({ email, password })
            .expect(200);

          expect(loginRes.body.token).toBeDefined();
          expect(loginRes.body.user.email).toBe(email.toLowerCase());

          // Decode login token
          const loginDecoded = jwt.decode(loginRes.body.token) as { userId: string; exp: number; iat: number };
          expect(loginDecoded).not.toBeNull();
          expect(loginDecoded.userId).toBe(registerRes.body.user.id);
          // Verify 24h expiry
          const loginExpiryDiff = loginDecoded.exp - loginDecoded.iat;
          expect(loginExpiryDiff).toBe(86400);
        }),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 2: Invalid registration input rejection
   * Generate malformed emails, short passwords, and duplicate emails;
   * verify 400/409 responses with specific messages.
   *
   * **Validates: Requirements 1.1, 1.3**
   */
  describe('Property 2: Invalid registration input rejection', () => {
    it('rejects malformed emails with 400', async () => {
      await fc.assert(
        fc.asyncProperty(invalidEmailArb, validPasswordArb, async (email, password) => {
          const res = await request(app)
            .post('/api/auth/register')
            .send({ email, password });

          expect(res.status).toBe(400);
          expect(res.body.error).toBeDefined();
          expect(res.body.error.code).toBe('VALIDATION_ERROR');
          expect(res.body.error.message.toLowerCase()).toContain('email');
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('rejects short passwords with 400', async () => {
      await fc.assert(
        fc.asyncProperty(validEmailArb, shortPasswordArb, async (email, password) => {
          __resetUsers();

          const res = await request(app)
            .post('/api/auth/register')
            .send({ email, password });

          expect(res.status).toBe(400);
          expect(res.body.error).toBeDefined();
          expect(res.body.error.code).toBe('VALIDATION_ERROR');
          expect(res.body.error.message.toLowerCase()).toContain('password');
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('rejects duplicate emails with 409', async () => {
      await fc.assert(
        fc.asyncProperty(validEmailArb, validPasswordArb, async (email, password) => {
          __resetUsers();

          // First registration should succeed
          await request(app)
            .post('/api/auth/register')
            .send({ email, password })
            .expect(201);

          // Second registration with same email should fail with 409
          const res = await request(app)
            .post('/api/auth/register')
            .send({ email, password: password + 'extra123' });

          expect(res.status).toBe(409);
          expect(res.body.error).toBeDefined();
          expect(res.body.error.code).toBe('CONFLICT');
          expect(res.body.error.message.toLowerCase()).toContain('already registered');
        }),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 3: Login error message uniformity
   * Generate invalid credentials (wrong email, wrong password);
   * verify identical 401 response bodies.
   *
   * **Validates: Requirements 1.2, 1.4**
   */
  describe('Property 3: Login error message uniformity', () => {
    it('returns identical 401 response bodies for wrong email and wrong password', async () => {
      await fc.assert(
        fc.asyncProperty(
          validEmailArb,
          validPasswordArb,
          validEmailArb,
          validPasswordArb,
          async (registeredEmail, registeredPassword, wrongEmail, wrongPassword) => {
            // Ensure wrong credentials are actually different
            fc.pre(wrongEmail.toLowerCase() !== registeredEmail.toLowerCase());
            fc.pre(wrongPassword !== registeredPassword);

            __resetUsers();

            // Register a user
            await request(app)
              .post('/api/auth/register')
              .send({ email: registeredEmail, password: registeredPassword })
              .expect(201);

            // Attempt login with wrong email (user not found)
            const wrongEmailRes = await request(app)
              .post('/api/auth/login')
              .send({ email: wrongEmail, password: registeredPassword });

            // Attempt login with wrong password
            const wrongPasswordRes = await request(app)
              .post('/api/auth/login')
              .send({ email: registeredEmail, password: wrongPassword });

            // Both should return 401
            expect(wrongEmailRes.status).toBe(401);
            expect(wrongPasswordRes.status).toBe(401);

            // Response structure should be identical (same code, same message, same details)
            // This ensures the API doesn't reveal whether the email or password was wrong
            expect(wrongEmailRes.body.error.code).toBe(wrongPasswordRes.body.error.code);
            expect(wrongEmailRes.body.error.message).toBe(wrongPasswordRes.body.error.message);
            expect(wrongEmailRes.body.error.code).toBe('UNAUTHORIZED');
            // The error should not contain field-specific hints like "email not found" or "wrong password"
            // The generic message "Invalid email or password" is acceptable as it doesn't reveal which field failed
            expect(wrongEmailRes.body.error.message).not.toMatch(/not found/i);
            expect(wrongEmailRes.body.error.message).not.toMatch(/incorrect/i);
            expect(wrongEmailRes.body.error.message).not.toMatch(/wrong/i);
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 4: Token gate on protected endpoints
   * Generate requests to protected paths with no token / expired token / garbage token;
   * verify 401 responses.
   *
   * **Validates: Requirements 1.5, 1.6**
   */
  describe('Property 4: Token gate on protected endpoints', () => {
    // Create a test app with the authenticate middleware applied
    const protectedApp = express();
    protectedApp.use(express.json());
    protectedApp.use(authenticate);
    protectedApp.get('/api/workspaces', (_req, res) => {
      res.json({ data: 'protected' });
    });
    protectedApp.post('/api/workspaces/:wsId/apps', (_req, res) => {
      res.json({ data: 'protected' });
    });
    protectedApp.get('/api/catalog', (_req, res) => {
      res.json({ data: 'protected' });
    });
    protectedApp.use(errorHandler);

    const protectedPaths = ['/api/workspaces', '/api/catalog'];

    const garbageTokenArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ._-'.split('')),
      { minLength: 5, maxLength: 80 }
    );

    it('returns 401 for requests with no token', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...protectedPaths), async (path) => {
          const res = await request(protectedApp).get(path);

          expect(res.status).toBe(401);
          expect(res.body.error).toBeDefined();
          expect(res.body.error.code).toBe('UNAUTHORIZED');
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('returns 401 for requests with expired token', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...protectedPaths), async (path) => {
          // Create an expired token (expired 1 hour ago)
          const expiredToken = jwt.sign(
            { userId: 'test-user-id' },
            process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing',
            { algorithm: 'HS256', expiresIn: '-1h' }
          );

          const res = await request(protectedApp)
            .get(path)
            .set('Authorization', `Bearer ${expiredToken}`);

          expect(res.status).toBe(401);
          expect(res.body.error).toBeDefined();
          expect(res.body.error.code).toBe('UNAUTHORIZED');
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('returns 401 for requests with garbage token', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...protectedPaths),
          garbageTokenArb,
          async (path, garbageToken) => {
            const res = await request(protectedApp)
              .get(path)
              .set('Authorization', `Bearer ${garbageToken}`);

            expect(res.status).toBe(401);
            expect(res.body.error).toBeDefined();
            expect(res.body.error.code).toBe('UNAUTHORIZED');
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);

    it('returns 401 for requests with token signed with wrong secret', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...protectedPaths),
          fc.stringOf(
            fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
            { minLength: 10, maxLength: 32 }
          ),
          async (path, wrongSecret) => {
            // Ensure wrong secret differs from actual secret
            fc.pre(wrongSecret !== (process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing'));

            const wrongSecretToken = jwt.sign(
              { userId: 'test-user-id' },
              wrongSecret,
              { algorithm: 'HS256', expiresIn: '24h' }
            );

            const res = await request(protectedApp)
              .get(path)
              .set('Authorization', `Bearer ${wrongSecretToken}`);

            expect(res.status).toBe(401);
            expect(res.body.error).toBeDefined();
            expect(res.body.error.code).toBe('UNAUTHORIZED');
          }
        ),
        { numRuns: 100 }
      );
    }, 30000);
  });
});
