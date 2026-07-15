import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  ResourceExhaustedError,
  DeploymentTimeoutError,
  DeploymentFailedError,
  DatabaseError,
  OrchestratorError,
  CatalogUnavailableError,
  ResourceVerificationUnavailableError,
} from '../../src/utils/errors';

describe('Custom Error Classes', () => {
  describe('AppError', () => {
    it('should create an error with code, message, statusCode, and details', () => {
      const err = new AppError('VALIDATION_ERROR', 'Invalid input', { field: 'email' });
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.message).toBe('Invalid input');
      expect(err.statusCode).toBe(400);
      expect(err.details).toEqual({ field: 'email' });
      expect(err).toBeInstanceOf(Error);
      expect(err).toBeInstanceOf(AppError);
    });

    it('should default details to an empty object', () => {
      const err = new AppError('NOT_FOUND', 'Not found');
      expect(err.details).toEqual({});
    });
  });

  describe('ValidationError', () => {
    it('should map to status 400', () => {
      const err = new ValidationError('Bad email format');
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('UnauthorizedError', () => {
    it('should map to status 401 with default message', () => {
      const err = new UnauthorizedError();
      expect(err.statusCode).toBe(401);
      expect(err.code).toBe('UNAUTHORIZED');
      expect(err.message).toBe('Authentication required');
    });
  });

  describe('ForbiddenError', () => {
    it('should map to status 403', () => {
      const err = new ForbiddenError();
      expect(err.statusCode).toBe(403);
      expect(err.code).toBe('FORBIDDEN');
    });
  });

  describe('NotFoundError', () => {
    it('should map to status 404', () => {
      const err = new NotFoundError('Workspace not found');
      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('NOT_FOUND');
    });
  });

  describe('ConflictError', () => {
    it('should map to status 409', () => {
      const err = new ConflictError('Duplicate email');
      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('CONFLICT');
    });
  });

  describe('ResourceExhaustedError', () => {
    it('should map to status 422', () => {
      const err = new ResourceExhaustedError('Memory exceeded', { required: 1024, available: 512 });
      expect(err.statusCode).toBe(422);
      expect(err.code).toBe('RESOURCE_EXHAUSTED');
      expect(err.details).toEqual({ required: 1024, available: 512 });
    });
  });

  describe('DeploymentTimeoutError', () => {
    it('should map to status 504', () => {
      const err = new DeploymentTimeoutError();
      expect(err.statusCode).toBe(504);
      expect(err.code).toBe('DEPLOYMENT_TIMEOUT');
    });
  });

  describe('DeploymentFailedError', () => {
    it('should map to status 500', () => {
      const err = new DeploymentFailedError('Container crashed');
      expect(err.statusCode).toBe(500);
      expect(err.code).toBe('DEPLOYMENT_FAILED');
    });
  });

  describe('DatabaseError', () => {
    it('should map to status 500', () => {
      const err = new DatabaseError('Schema creation failed');
      expect(err.statusCode).toBe(500);
      expect(err.code).toBe('DATABASE_ERROR');
    });
  });

  describe('OrchestratorError', () => {
    it('should map to status 502', () => {
      const err = new OrchestratorError();
      expect(err.statusCode).toBe(502);
      expect(err.code).toBe('ORCHESTRATOR_ERROR');
    });
  });

  describe('CatalogUnavailableError', () => {
    it('should map to status 503', () => {
      const err = new CatalogUnavailableError();
      expect(err.statusCode).toBe(503);
      expect(err.code).toBe('CATALOG_UNAVAILABLE');
    });
  });

  describe('ResourceVerificationUnavailableError', () => {
    it('should map to status 503', () => {
      const err = new ResourceVerificationUnavailableError();
      expect(err.statusCode).toBe(503);
      expect(err.code).toBe('RESOURCE_VERIFICATION_UNAVAILABLE');
    });
  });
});
