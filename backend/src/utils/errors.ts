/**
 * Custom error classes for each application error code.
 * Maps to the consistent error JSON format defined in the design.
 */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RESOURCE_EXHAUSTED'
  | 'DEPLOYMENT_TIMEOUT'
  | 'DEPLOYMENT_FAILED'
  | 'DATABASE_ERROR'
  | 'ORCHESTRATOR_ERROR'
  | 'CATALOG_UNAVAILABLE'
  | 'RESOURCE_VERIFICATION_UNAVAILABLE';

const ERROR_STATUS_MAP: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RESOURCE_EXHAUSTED: 422,
  DEPLOYMENT_TIMEOUT: 504,
  DEPLOYMENT_FAILED: 500,
  DATABASE_ERROR: 500,
  ORCHESTRATOR_ERROR: 502,
  CATALOG_UNAVAILABLE: 503,
  RESOURCE_VERIFICATION_UNAVAILABLE: 503,
};

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = ERROR_STATUS_MAP[code];
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('VALIDATION_ERROR', message, details);
    this.name = 'ValidationError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Authentication required', details: Record<string, unknown> = {}) {
    super('UNAUTHORIZED', message, details);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Access denied', details: Record<string, unknown> = {}) {
    super('FORBIDDEN', message, details);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = 'Resource not found', details: Record<string, unknown> = {}) {
    super('NOT_FOUND', message, details);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('CONFLICT', message, details);
    this.name = 'ConflictError';
  }
}

export class ResourceExhaustedError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('RESOURCE_EXHAUSTED', message, details);
    this.name = 'ResourceExhaustedError';
  }
}

export class DeploymentTimeoutError extends AppError {
  constructor(message: string = 'Deployment did not complete within 120 seconds', details: Record<string, unknown> = {}) {
    super('DEPLOYMENT_TIMEOUT', message, details);
    this.name = 'DeploymentTimeoutError';
  }
}

export class DeploymentFailedError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('DEPLOYMENT_FAILED', message, details);
    this.name = 'DeploymentFailedError';
  }
}

export class DatabaseError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('DATABASE_ERROR', message, details);
    this.name = 'DatabaseError';
  }
}

export class OrchestratorError extends AppError {
  constructor(message: string = 'Orchestrator unavailable', details: Record<string, unknown> = {}) {
    super('ORCHESTRATOR_ERROR', message, details);
    this.name = 'OrchestratorError';
  }
}

export class CatalogUnavailableError extends AppError {
  constructor(message: string = 'App catalog temporarily unavailable', details: Record<string, unknown> = {}) {
    super('CATALOG_UNAVAILABLE', message, details);
    this.name = 'CatalogUnavailableError';
  }
}

export class ResourceVerificationUnavailableError extends AppError {
  constructor(message: string = 'Resource verification temporarily unavailable', details: Record<string, unknown> = {}) {
    super('RESOURCE_VERIFICATION_UNAVAILABLE', message, details);
    this.name = 'ResourceVerificationUnavailableError';
  }
}

export class HetznerApiError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('ORCHESTRATOR_ERROR', message, details);
    this.name = 'HetznerApiError';
  }
}

export class ProvisioningTimeoutError extends AppError {
  constructor(message: string = 'Server provisioning timed out', details: Record<string, unknown> = {}) {
    super('DEPLOYMENT_TIMEOUT', message, details);
    this.name = 'ProvisioningTimeoutError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message: string = 'Service not configured', details: Record<string, unknown> = {}) {
    super('CATALOG_UNAVAILABLE', message, details);
    this.name = 'ServiceUnavailableError';
  }
}
