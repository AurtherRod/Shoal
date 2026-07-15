import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { apiClient, setAuthStoreAccessor, ApiClientError } from '@/lib/apiClient';

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock window.location
const mockLocation = { href: '' };
Object.defineProperty(window, 'location', {
  value: mockLocation,
  writable: true,
});

// Suppress unhandled rejection warnings from retry logic in tests
const originalListeners = process.listeners('unhandledRejection');
beforeAll(() => {
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', () => {});
});
afterAll(() => {
  process.removeAllListeners('unhandledRejection');
  originalListeners.forEach((listener) =>
    process.on('unhandledRejection', listener as NodeJS.UnhandledRejectionListener),
  );
});

describe('ApiClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch.mockReset();
    mockLocation.href = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    // Reset the auth store accessor
    setAuthStoreAccessor(() => ({ token: null, logout: vi.fn() }));
  });

  describe('HTTP methods', () => {
    it('get() makes a GET request and returns parsed JSON', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: 'test' }),
      });

      const result = await apiClient.get<{ data: string }>('/api/test');

      expect(result).toEqual({ data: 'test' });
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/test',
        expect.objectContaining({ method: 'GET' }),
      );
    });

    it('post() makes a POST request with JSON body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ id: '1' }),
      });

      const result = await apiClient.post<{ id: string }>('/api/items', { name: 'test' });

      expect(result).toEqual({ id: '1' });
      const call = mockFetch.mock.calls[0];
      expect(call[1].method).toBe('POST');
      expect(call[1].body).toBe(JSON.stringify({ name: 'test' }));
    });

    it('put() makes a PUT request with JSON body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ updated: true }),
      });

      await apiClient.put('/api/items/1', { name: 'updated' });

      const call = mockFetch.mock.calls[0];
      expect(call[1].method).toBe('PUT');
      expect(call[1].body).toBe(JSON.stringify({ name: 'updated' }));
    });

    it('delete() makes a DELETE request', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 204,
        json: () => Promise.reject(new Error('No content')),
      });

      const result = await apiClient.delete('/api/items/1');

      expect(result).toBeUndefined();
      const call = mockFetch.mock.calls[0];
      expect(call[1].method).toBe('DELETE');
    });
  });

  describe('Bearer token attachment', () => {
    it('attaches Authorization header when token exists', async () => {
      setAuthStoreAccessor(() => ({ token: 'my-jwt-token', logout: vi.fn() }));
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
      });

      await apiClient.get('/api/protected');

      const call = mockFetch.mock.calls[0];
      expect(call[1].headers['Authorization']).toBe('Bearer my-jwt-token');
    });

    it('does not attach Authorization header when token is null', async () => {
      setAuthStoreAccessor(() => ({ token: null, logout: vi.fn() }));
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
      });

      await apiClient.get('/api/public');

      const call = mockFetch.mock.calls[0];
      expect(call[1].headers['Authorization']).toBeUndefined();
    });
  });

  describe('401 handling', () => {
    it('calls logout and redirects to /login on 401 response', async () => {
      const mockLogout = vi.fn();
      setAuthStoreAccessor(() => ({ token: 'token', logout: mockLogout }));
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: () => Promise.resolve({ error: { message: 'Unauthorized' } }),
      });

      await expect(apiClient.get('/api/protected')).rejects.toThrow();

      expect(mockLogout).toHaveBeenCalled();
      expect(mockLocation.href).toBe('/login');
    });

    it('does not retry on 401', async () => {
      const mockLogout = vi.fn();
      setAuthStoreAccessor(() => ({ token: 'token', logout: mockLogout }));
      mockFetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: () => Promise.resolve({ error: { message: 'Unauthorized' } }),
      });

      await expect(apiClient.get('/api/protected')).rejects.toThrow();

      // Only 1 fetch call — no retries
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('4xx error handling (non-401)', () => {
    it('throws ApiClientError with response body on 400', async () => {
      const errorBody = { error: { code: 'VALIDATION', message: 'Bad input', details: {} } };
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: () => Promise.resolve(errorBody),
      });

      await expect(apiClient.post('/api/items', {})).rejects.toMatchObject({
        status: 400,
        body: errorBody,
      });
    });

    it('does not retry on 4xx errors', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 422,
        json: () => Promise.resolve({ error: { message: 'Unprocessable' } }),
      });

      await expect(apiClient.post('/api/items', {})).rejects.toThrow();

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('throws ApiClientError for 409 Conflict', async () => {
      const errorBody = { error: { code: 'CONFLICT', message: 'Already exists', details: {} } };
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: () => Promise.resolve(errorBody),
      });

      try {
        await apiClient.post('/api/items', {});
      } catch (err) {
        expect(err).toBeInstanceOf(ApiClientError);
        expect((err as ApiClientError).status).toBe(409);
        expect((err as ApiClientError).body).toEqual(errorBody);
      }
    });
  });

  describe('Retry with exponential backoff', () => {
    it('retries up to 3 times on 5xx errors with exponential delays', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });

      const promise = apiClient.get('/api/failing');

      // Advance through all retry delays: 1s + 2s + 4s + buffer
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(promise).rejects.toThrow();
      expect(mockFetch).toHaveBeenCalledTimes(4); // 1 initial + 3 retries
    });

    it('succeeds on retry after initial failure', async () => {
      mockFetch
        .mockResolvedValueOnce({ ok: false, status: 503, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });

      const promise = apiClient.get<{ ok: boolean }>('/api/flaky');

      // Wait for retry delay (1s for first retry)
      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;
      expect(result).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('retries on network errors (TypeError)', async () => {
      mockFetch
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ data: 1 }) });

      const promise = apiClient.get<{ data: number }>('/api/network');

      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;
      expect(result).toEqual({ data: 1 });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('Request timeout', () => {
    it('aborts request after 30 seconds', async () => {
      // Simulate a request that never resolves — the AbortController should fire
      mockFetch.mockImplementation((_url: string, options: RequestInit) => {
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      });

      const promise = apiClient.get('/api/slow');

      // Advance past the timeout for all retry attempts (30s * 4 + backoff delays)
      await vi.advanceTimersByTimeAsync(130_000);

      await expect(promise).rejects.toThrow('Request timed out');
    });
  });

  describe('204 No Content', () => {
    it('returns undefined for 204 responses', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 204,
      });

      const result = await apiClient.delete('/api/items/1');
      expect(result).toBeUndefined();
    });
  });
});
