import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';

/**
 * List of path prefixes that do not require authentication.
 * When this middleware is used globally, routes registered before it
 * in the Express stack (health, auth) are never reached by this middleware.
 * This check exists as a safety net for direct per-router usage.
 */
const PUBLIC_PATHS = ['/api/auth/register', '/api/auth/login', '/api/health'];

interface JwtPayload {
  userId: string;
  iat: number;
  exp: number;
}

/**
 * JWT authentication middleware.
 * Extracts and verifies Bearer token from the Authorization header.
 * Attaches `userId` to the request object on success.
 * Skips authentication for public paths (safety net).
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  // Skip auth for public paths (use originalUrl for app-level mounting)
  const checkPath = req.originalUrl || req.path;
  if (PUBLIC_PATHS.some(p => checkPath === p || checkPath.startsWith(p + '/'))) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;

  if (!authHeader) {
    next(new UnauthorizedError('Missing authorization token'));
    return;
  }

  if (!authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Invalid authorization format'));
    return;
  }

  const token = authHeader.slice(7);

  if (!token) {
    next(new UnauthorizedError('Missing authorization token'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayload;

    if (!decoded.userId) {
      next(new UnauthorizedError('Invalid token payload'));
      return;
    }

    req.userId = decoded.userId;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      next(new UnauthorizedError('Token has expired'));
      return;
    }
    if (error instanceof jwt.JsonWebTokenError) {
      next(new UnauthorizedError('Invalid token'));
      return;
    }
    next(new UnauthorizedError('Authentication failed'));
  }
}
