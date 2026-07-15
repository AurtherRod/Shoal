import { Request, Response, NextFunction } from 'express';
import { requestLogger } from '../../../src/middleware/requestLogger';

describe('requestLogger middleware', () => {
  let req: Partial<Request>;
  let res: Partial<Response> & { on: jest.Mock };
  let next: NextFunction;
  let writeSpy: jest.SpyInstance;

  beforeEach(() => {
    req = {
      method: 'GET',
      originalUrl: '/api/health',
      path: '/api/health',
    };

    const finishCallbacks: Array<() => void> = [];
    res = {
      statusCode: 200,
      on: jest.fn((event: string, cb: () => void) => {
        if (event === 'finish') {
          finishCallbacks.push(cb);
        }
        return res as Response;
      }),
    };

    next = jest.fn();
    writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    // Store reference to trigger finish
    (res as any)._finishCallbacks = finishCallbacks;
  });

  afterEach(() => {
    writeSpy.mockRestore();
  });

  it('should call next immediately', () => {
    requestLogger(req as Request, res as unknown as Response, next);
    expect(next).toHaveBeenCalled();
  });

  it('should register a finish event listener on the response', () => {
    requestLogger(req as Request, res as unknown as Response, next);
    expect(res.on).toHaveBeenCalledWith('finish', expect.any(Function));
  });

  it('should log JSON to stdout when response finishes', () => {
    requestLogger(req as Request, res as unknown as Response, next);

    // Trigger the finish event
    const finishCallbacks = (res as any)._finishCallbacks;
    finishCallbacks[0]();

    expect(writeSpy).toHaveBeenCalledTimes(1);
    const logLine = writeSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(logLine.trim());

    expect(parsed.method).toBe('GET');
    expect(parsed.path).toBe('/api/health');
    expect(parsed.status).toBe(200);
    expect(parsed.timestamp).toBeDefined();
    expect(typeof parsed.duration_ms).toBe('number');
  });

  it('should include correct status code in log', () => {
    res.statusCode = 404;
    req.method = 'POST';
    req.originalUrl = '/api/workspaces';

    requestLogger(req as Request, res as unknown as Response, next);

    const finishCallbacks = (res as any)._finishCallbacks;
    finishCallbacks[0]();

    const logLine = writeSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(logLine.trim());

    expect(parsed.method).toBe('POST');
    expect(parsed.path).toBe('/api/workspaces');
    expect(parsed.status).toBe(404);
  });

  it('should use path if originalUrl is not available', () => {
    req.originalUrl = '';
    Object.defineProperty(req, 'path', { value: '/fallback/path', writable: true });

    requestLogger(req as Request, res as unknown as Response, next);

    const finishCallbacks = (res as any)._finishCallbacks;
    finishCallbacks[0]();

    const logLine = writeSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(logLine.trim());

    expect(parsed.path).toBe('/fallback/path');
  });
});
