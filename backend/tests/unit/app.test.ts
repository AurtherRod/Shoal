import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import * as memoryService from '../../src/services/memoryService';
import * as database from '../../src/config/database';

// Mock the memoryService module
jest.mock('../../src/services/memoryService');
// Mock the database module to prevent actual DB connections
jest.mock('../../src/config/database');

const mockedGetMemoryStatus = memoryService.getMemoryStatus as jest.MockedFunction<
  typeof memoryService.getMemoryStatus
>;
const mockedQuery = database.query as jest.MockedFunction<typeof database.query>;

const TEST_JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing';

function generateToken(userId: string): string {
  return jwt.sign({ userId }, TEST_JWT_SECRET, { algorithm: 'HS256', expiresIn: '24h' });
}

describe('Express App', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('GET /api/health', () => {
    it('should return 200 with status ok and memory info when memoryService succeeds', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 1024,
        availableBudgetMb: 5120,
        runningInstances: 2,
      });

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: 'ok',
        memory: {
          infrastructure_reserved_mb: 2048,
          total_allocated_to_apps_mb: 1024,
          available_capacity_mb: 5120,
          running_instances: 2,
        },
      });
    });

    it('should return 200 with status ok and memory null when memoryService throws', async () => {
      mockedGetMemoryStatus.mockRejectedValue(new Error('Database connection failed'));

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: 'ok',
        memory: null,
      });
    });

    it('should return memory with zero values when no apps are running', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.memory).toEqual({
        infrastructure_reserved_mb: 2048,
        total_allocated_to_apps_mb: 0,
        available_capacity_mb: 6144,
        running_instances: 0,
      });
    });

    it('should always return infrastructure_reserved_mb as 2048', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 3000,
        availableBudgetMb: 3144,
        runningInstances: 5,
      });

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.memory.infrastructure_reserved_mb).toBe(2048);
    });

    it('should not require authentication', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      // No Authorization header
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
    });
  });

  describe('CORS', () => {
    it('should include CORS headers in responses', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      const res = await request(app)
        .get('/api/health')
        .set('Origin', 'http://localhost:3001');
      expect(res.headers['access-control-allow-origin']).toBe('*');
    });
  });

  describe('JSON body parsing', () => {
    it('should parse JSON request bodies', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      const res = await request(app)
        .get('/api/health')
        .set('Content-Type', 'application/json')
        .send('{}');
      expect(res.status).toBe(200);
    });
  });

  describe('Request logging', () => {
    it('should log requests to stdout', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      const writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

      await request(app).get('/api/health');

      // Should have written at least one JSON log line
      expect(writeSpy).toHaveBeenCalled();
      const logLine = writeSpy.mock.calls[0][0] as string;
      const parsed = JSON.parse(logLine);
      expect(parsed).toHaveProperty('timestamp');
      expect(parsed).toHaveProperty('method', 'GET');
      expect(parsed).toHaveProperty('path', '/api/health');
      expect(parsed).toHaveProperty('status', 200);
      expect(parsed).toHaveProperty('duration_ms');

      writeSpy.mockRestore();
    });
  });

  describe('Global authentication', () => {
    it('should return 401 for protected routes without token', async () => {
      const res = await request(app).get('/api/catalog');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('should return 401 for protected routes with invalid token', async () => {
      const res = await request(app)
        .get('/api/catalog')
        .set('Authorization', 'Bearer invalid-token');
      expect(res.status).toBe(401);
    });

    it('should allow access to auth routes without token', async () => {
      // Mock DB to return no existing user (for registration check)
      mockedQuery.mockResolvedValue({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] } as any);

      // POST /api/auth/register with invalid data should get a validation error, not auth error
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'bad', password: 'short' });
      // Should get 400 (validation error from service), not 401 from auth middleware
      // This proves the auth middleware did not intercept the request
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should allow access to health endpoint without token', async () => {
      mockedGetMemoryStatus.mockResolvedValue({
        infrastructureReservedMb: 2048,
        totalAllocatedToAppsMb: 0,
        availableBudgetMb: 6144,
        runningInstances: 0,
      });

      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
    });

    it('should allow access to protected routes with valid token', async () => {
      const token = generateToken('test-user-id');
      // Catalog route is protected, but with a valid token it should pass auth
      // (may return a DB error since we mocked the database, but not 401)
      const res = await request(app)
        .get('/api/catalog')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).not.toBe(401);
    });
  });

  describe('404 handling', () => {
    it('should return 401 for unknown routes without token (auth runs first)', async () => {
      const res = await request(app).get('/api/nonexistent');
      expect(res.status).toBe(401);
    });

    it('should return 404 for unknown routes with valid token', async () => {
      const token = generateToken('test-user-id');
      const res = await request(app)
        .get('/api/nonexistent')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('Middleware order', () => {
    it('should apply CORS before auth (OPTIONS requests succeed without token)', async () => {
      const res = await request(app)
        .options('/api/catalog')
        .set('Origin', 'http://localhost:3001')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.headers['access-control-allow-origin']).toBe('*');
      // OPTIONS preflight should succeed (CORS handles it)
      expect(res.status).toBe(204);
    });
  });
});
