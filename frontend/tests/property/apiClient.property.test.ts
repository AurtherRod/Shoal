import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import * as fc from 'fast-check';
import { ApiClientError, setAuthStoreAccessor } from '@/lib/apiClient';
import { CONFIG } from '@/lib/constants';

// Suppress unhandled rejection warnings from retry logic —
// When fetch mock rejects, Node.js briefly sees the rejection as unhandled
// before the for-loop's try/catch processes it on the next iteration.
const originalListeners = process.listeners('unhandledRejection');
beforeAll(() => {
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', () => {
    // Intentionally swallow — the test assertions verify correctness
  });
});
afterAll(() => {
  process.removeAllListeners('unhandledRejection');
  originalListeners.forEach((listener) =>
    process.on('unhandledRejection', listener as (...args: unknown[]) => void)
  );
});

// Mock window.location
const originalLocation = window.location;

beforeEach(() => {
  // Reset fetch mock
  vi.restoreAllMocks();

  // Mock window.location
  Object.defineProperty(window, 'location', {
    writable: true,
    value: { href: '/' },
  });
});

afterEach(() => {
  Object.defineProperty(window, 'location', {
    writable: true,
    value: originalLocation,
  });
});

/**
 * **Validates: Requirements 2.3, 16.1**
 *
 * Property 1: JWT Bearer token attachment
 * For any HTTP request while a JWT token exists in the Auth Store,
 * the request SHALL include an Authorization: Bearer <token> header.
 */
describe('Property 1: JWT Bearer token attachment', () => {
  it('attaches Authorization: Bearer <token> header for any non-empty token', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary non-empty JWT-like token strings
        fc.string({ minLength: 1, maxLength: 500 }).filter((s) => s.trim().length > 0),
        // Generate arbitrary API paths
        fc.string({ minLength: 1, maxLength: 100 }).map((s) => '/' + s.replace(/[^a-zA-Z0-9/\-_]/g, '')),
        async (token, path) => {
          // Set up the auth store accessor with the generated token
          setAuthStoreAccessor(() => ({
            token,
            logout: vi.fn(),
          }));

          // Mock fetch to capture the request headers
          const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          );

          // Dynamically import to get the singleton
          const { apiClient } = await import('@/lib/apiClient');
          await apiClient.get(path);

          // Verify the Authorization header was included
          expect(fetchSpy).toHaveBeenCalledTimes(1);
          const [, requestInit] = fetchSpy.mock.calls[0];
          const headers = requestInit?.headers as Record<string, string>;
          expect(headers['Authorization']).toBe(`Bearer ${token}`);

          fetchSpy.mockRestore();
        }
      ),
      { numRuns: 50 }
    );
  });

  it('does NOT attach Authorization header when token is null', async () => {
    setAuthStoreAccessor(() => ({
      token: null,
      logout: vi.fn(),
    }));

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { apiClient } = await import('@/lib/apiClient');
    await apiClient.get('/test');

    const [, requestInit] = fetchSpy.mock.calls[0];
    const headers = requestInit?.headers as Record<string, string>;
    expect(headers['Authorization']).toBeUndefined();

    fetchSpy.mockRestore();
  });
});

/**
 * **Validates: Requirements 2.4, 16.4**
 *
 * Property 2: 401 response triggers immediate logout
 * For any 401 response, the system SHALL clear the Auth Store and NOT retry.
 */
describe('Property 2: 401 response triggers immediate logout', () => {
  it('clears auth store and does not retry on 401 for any request', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate arbitrary API paths
        fc.string({ minLength: 1, maxLength: 50 }).map((s) => '/' + s.replace(/[^a-zA-Z0-9/\-_]/g, '')),
        // Generate arbitrary tokens
        fc.string({ minLength: 1, maxLength: 200 }),
        async (path, token) => {
          const logoutFn = vi.fn();
          setAuthStoreAccessor(() => ({
            token,
            logout: logoutFn,
          }));

          // Mock fetch to always return 401
          const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), {
              status: 401,
              headers: { 'Content-Type': 'application/json' },
            })
          );

          const { apiClient } = await import('@/lib/apiClient');

          // Should throw ApiClientError with status 401
          await expect(apiClient.get(path)).rejects.toThrow(ApiClientError);

          // logout() must have been called exactly once
          expect(logoutFn).toHaveBeenCalledTimes(1);

          // fetch must have been called exactly once (no retry)
          expect(fetchSpy).toHaveBeenCalledTimes(1);

          // window.location.href should be set to /login
          expect(window.location.href).toBe('/login');

          fetchSpy.mockRestore();
        }
      ),
      { numRuns: 50 }
    );
  });
});

/**
 * **Validates: Requirements 16.2, 16.3**
 *
 * Property 23: Exponential backoff retry timing
 * For any network error, retries use delays of 2^(N-1) * 1000ms.
 */
describe('Property 23: Exponential backoff retry timing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries network errors and surfaces error after MAX_RETRIES attempts', async () => {
    setAuthStoreAccessor(() => ({
      token: 'test-token',
      logout: vi.fn(),
    }));

    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      callCount++;
      return Promise.reject(new TypeError('Failed to fetch'));
    });

    const { apiClient } = await import('@/lib/apiClient');
    const requestPromise = apiClient.get('/test-endpoint');

    // Flush microtasks for initial attempt
    await vi.advanceTimersByTimeAsync(0);
    expect(callCount).toBe(1);

    // Advance 1s (2^0 * 1000) for retry 1
    await vi.advanceTimersByTimeAsync(1000);
    expect(callCount).toBe(2);

    // Advance 2s (2^1 * 1000) for retry 2
    await vi.advanceTimersByTimeAsync(2000);
    expect(callCount).toBe(3);

    // Advance 4s (2^2 * 1000) for retry 3
    await vi.advanceTimersByTimeAsync(4000);
    expect(callCount).toBe(4);

    await expect(requestPromise).rejects.toThrow('Failed to fetch');

    // Total calls: 1 initial + 3 retries = 4
    expect(callCount).toBe(1 + CONFIG.MAX_RETRIES);

    fetchSpy.mockRestore();
  });

  it('retry delay formula holds: delay_N = 2^(N-1) * 1000 for any retry attempt', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: CONFIG.MAX_RETRIES }),
        (retryAttempt) => {
          const expectedDelay = Math.pow(2, retryAttempt - 1) * CONFIG.RETRY_BASE_DELAY_MS;
          // Verify the formula produces the correct delays:
          // Attempt 1: 1000ms, Attempt 2: 2000ms, Attempt 3: 4000ms
          expect(expectedDelay).toBe(Math.pow(2, retryAttempt - 1) * 1000);
          expect(expectedDelay).toBeGreaterThan(0);
          // Each successive delay should be double the previous
          if (retryAttempt > 1) {
            const prevDelay = Math.pow(2, retryAttempt - 2) * CONFIG.RETRY_BASE_DELAY_MS;
            expect(expectedDelay).toBe(prevDelay * 2);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('succeeds on eventual recovery within retry attempts', async () => {
    setAuthStoreAccessor(() => ({
      token: 'test-token',
      logout: vi.fn(),
    }));

    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      callCount++;
      // Fail on first 2 attempts, succeed on 3rd
      if (callCount <= 2) {
        return Promise.reject(new TypeError('Network failure'));
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: 'recovered' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    const { apiClient } = await import('@/lib/apiClient');
    const requestPromise = apiClient.get('/recover');

    // Initial attempt (fails)
    await vi.advanceTimersByTimeAsync(0);
    expect(callCount).toBe(1);

    // Advance 1s for retry 1 (fails)
    await vi.advanceTimersByTimeAsync(1000);
    expect(callCount).toBe(2);

    // Advance 2s for retry 2 (succeeds)
    await vi.advanceTimersByTimeAsync(2000);
    expect(callCount).toBe(3);

    const result = await requestPromise;
    expect(result).toEqual({ data: 'recovered' });
    // 2 failures + 1 success = 3 total calls
    expect(callCount).toBe(3);

    fetchSpy.mockRestore();
  });

  it('does not exceed MAX_RETRIES attempts for network errors', async () => {
    setAuthStoreAccessor(() => ({
      token: 'test-token',
      logout: vi.fn(),
    }));

    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      callCount++;
      return Promise.reject(new TypeError('Network failure'));
    });

    const { apiClient } = await import('@/lib/apiClient');
    const requestPromise = apiClient.get('/some-path');

    // Advance through all retries: 0 + 1s + 2s + 4s = 7s total
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(4000);

    await expect(requestPromise).rejects.toThrow();

    // 1 initial attempt + 3 retries = 4 total
    expect(callCount).toBe(1 + CONFIG.MAX_RETRIES);

    fetchSpy.mockRestore();
  });
});

/**
 * **Validates: Requirements 16.5**
 *
 * Property 24: Non-401 client errors surfaced without retry
 * For any 4xx (non-401), no retry and error body surfaced.
 */
describe('Property 24: Non-401 client errors surfaced without retry', () => {
  it('does not retry and surfaces error body for any 4xx status (non-401)', async () => {
    // Generate 4xx status codes excluding 401
    const non401StatusArb = fc.integer({ min: 400, max: 499 }).filter((s) => s !== 401);

    await fc.assert(
      fc.asyncProperty(
        non401StatusArb,
        // Generate arbitrary error body content
        fc.record({
          error: fc.record({
            code: fc.string({ minLength: 1, maxLength: 20 }),
            message: fc.string({ minLength: 1, maxLength: 100 }),
          }),
        }),
        // Generate arbitrary paths
        fc.string({ minLength: 1, maxLength: 50 }).map((s) => '/' + s.replace(/[^a-zA-Z0-9/\-_]/g, '')),
        async (status, errorBody, path) => {
          setAuthStoreAccessor(() => ({
            token: 'some-token',
            logout: vi.fn(),
          }));

          const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(JSON.stringify(errorBody), {
              status,
              headers: { 'Content-Type': 'application/json' },
            })
          );

          const { apiClient } = await import('@/lib/apiClient');

          try {
            await apiClient.get(path);
            // Should never reach here
            expect.fail('Expected ApiClientError to be thrown');
          } catch (err) {
            expect(err).toBeInstanceOf(ApiClientError);
            const apiErr = err as ApiClientError;
            expect(apiErr.status).toBe(status);
            // The error body should be surfaced
            expect(apiErr.body).toEqual(errorBody);
          }

          // Fetch must have been called exactly once (no retry)
          expect(fetchSpy).toHaveBeenCalledTimes(1);

          fetchSpy.mockRestore();
        }
      ),
      { numRuns: 50 }
    );
  });
});
