import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../src/middleware/errorHandler';
import {
  ValidationError,
  NotFoundError,
  ResourceExhaustedError,
  AppError,
} from '../../src/utils/errors';

// Create a minimal Express app for testing the error handler
function createTestApp() {
  const app = express();
  app.use(express.json());

  // Route that throws AppError
  app.get('/app-error', (_req, _res, next) => {
    next(new NotFoundError('Workspace not found'));
  });

  // Route that throws ValidationError with details
  app.get('/validation-error', (_req, _res, next) => {
    next(new ValidationError('Invalid email format', { field: 'email' }));
  });

  // Route that throws ResourceExhaustedError
  app.get('/resource-error', (_req, _res, next) => {
    next(new ResourceExhaustedError('Insufficient memory to deploy twenty (requires 1024 MB, available: 512 MB)', {
      required_mb: 1024,
      available_mb: 512,
    }));
  });

  // Route that throws unexpected error
  app.get('/unexpected-error', (_req, _res, next) => {
    next(new Error('Something broke'));
  });

  // Route to trigger JSON parse error
  app.post('/json-body', (req, res) => {
    res.json(req.body);
  });

  app.use(errorHandler);
  return app;
}

describe('Error Handler Middleware', () => {
  const app = createTestApp();

  it('should format AppError responses with code, message, and details', async () => {
    const res = await request(app).get('/app-error');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Workspace not found',
        details: {},
      },
    });
  });

  it('should include details in the error response', async () => {
    const res = await request(app).get('/validation-error');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid email format',
        details: { field: 'email' },
      },
    });
  });

  it('should handle resource exhausted errors with full detail', async () => {
    const res = await request(app).get('/resource-error');
    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: {
        code: 'RESOURCE_EXHAUSTED',
        message: 'Insufficient memory to deploy twenty (requires 1024 MB, available: 512 MB)',
        details: { required_mb: 1024, available_mb: 512 },
      },
    });
  });

  it('should handle unexpected errors without leaking details', async () => {
    const res = await request(app).get('/unexpected-error');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        details: {},
      },
    });
  });

  it('should handle malformed JSON bodies', async () => {
    const res = await request(app)
      .post('/json-body')
      .set('Content-Type', 'application/json')
      .send('{ invalid json }');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid JSON in request body',
        details: {},
      },
    });
  });
});
