import { Request, Response, NextFunction } from 'express';

/**
 * Simple request logging middleware.
 * Logs method, path, status code, response time, and timestamp as JSON to stdout.
 * Designed for low memory footprint on the 8GB VPS.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  res.on('finish', () => {
    const log = {
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.originalUrl || req.path,
      status: res.statusCode,
      duration_ms: Date.now() - start,
    };

    // Write JSON log to stdout (no buffering, minimal memory)
    process.stdout.write(JSON.stringify(log) + '\n');
  });

  next();
}
