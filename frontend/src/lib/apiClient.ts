import { CONFIG } from './constants';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

/**
 * Auth store accessor type - allows the API client to read auth state
 * without creating circular dependencies with Zustand stores.
 */
interface AuthStoreAccessor {
  token: string | null;
  logout: () => void;
}

/**
 * Lazily-bound reference to the auth store's getState function.
 * Set by the auth store on initialization to avoid circular imports.
 */
let getAuthState: (() => AuthStoreAccessor) | null = null;

/**
 * Register the auth store accessor so the API client can read the JWT token
 * and trigger logout without importing the store directly.
 */
export function setAuthStoreAccessor(accessor: () => AuthStoreAccessor): void {
  getAuthState = accessor;
}

/**
 * Per-request overrides.
 * - timeoutMs: override the default 30s abort timeout (deployments need minutes)
 * - retry: set false for non-idempotent calls that must never be replayed
 */
export interface RequestOptions {
  timeoutMs?: number;
  retry?: boolean;
}

/**
 * Custom error class for API errors that includes the response body.
 */
export class ApiClientError extends Error {
  public status: number;
  public body: unknown;

  constructor(status: number, body: unknown) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? (body as { error?: { message?: string } }).error?.message || `HTTP ${status}`
        : `HTTP ${status}`;
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.body = body;
  }
}

/**
 * API Client using native fetch with:
 * - Bearer token attachment from Auth Store
 * - AbortController-based 30s request timeout
 * - Exponential backoff retry (1s base, max 3 retries) for network errors/timeouts
 * - Immediate logout + redirect on 401 (no retry)
 * - Immediate throw on 4xx non-401 (no retry)
 */
class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async get<T>(
    path: string,
    headers?: Record<string, string>,
    opts?: RequestOptions,
  ): Promise<T> {
    return this.request<T>(path, { method: 'GET', headers }, opts);
  }

  async post<T>(
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
    opts?: RequestOptions,
  ): Promise<T> {
    return this.request<T>(
      path,
      {
        method: 'POST',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      opts,
    );
  }

  async put<T>(
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
    opts?: RequestOptions,
  ): Promise<T> {
    return this.request<T>(
      path,
      {
        method: 'PUT',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      opts,
    );
  }

  async delete<T>(
    path: string,
    headers?: Record<string, string>,
    opts?: RequestOptions,
  ): Promise<T> {
    return this.request<T>(path, { method: 'DELETE', headers }, opts);
  }

  private async request<T>(
    path: string,
    options: RequestInit,
    opts?: RequestOptions,
  ): Promise<T> {
    let lastError: unknown;
    const timeoutMs = opts?.timeoutMs ?? CONFIG.REQUEST_TIMEOUT_MS;
    // Long-running, non-idempotent calls (deployments) must not be replayed:
    // a retried POST can start a second deployment of the same app.
    const maxRetries = opts?.retry === false ? 0 : CONFIG.MAX_RETRIES;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      // Exponential backoff delay before retry (skip on first attempt)
      if (attempt > 0) {
        const delay = Math.pow(2, attempt - 1) * CONFIG.RETRY_BASE_DELAY_MS;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        // Build headers with Content-Type and Bearer token
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(options.headers as Record<string, string>),
        };

        if (getAuthState) {
          const { token } = getAuthState();
          if (token) {
            headers['Authorization'] = `Bearer ${token}`;
          }
        }

        const response = await fetch(`${this.baseUrl}${path}`, {
          ...options,
          headers,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        // 401: clear auth store, redirect to login, no retry
        if (response.status === 401) {
          if (getAuthState) {
            getAuthState().logout();
          }
          window.location.href = '/login';
          throw new ApiClientError(401, { error: { message: 'Unauthorized' } });
        }

        // 4xx (non-401): throw immediately with response body, no retry
        if (response.status >= 400 && response.status < 500) {
          const errorBody = await response.json().catch(() => ({}));
          throw new ApiClientError(response.status, errorBody);
        }

        // 5xx: retriable server error
        if (response.status >= 500) {
          const errorBody = await response.json().catch(() => ({}));
          lastError = new ApiClientError(response.status, errorBody);
          if (attempt < maxRetries) continue;
          throw lastError;
        }

        // Success: 204 returns undefined, otherwise parse JSON
        if (response.status === 204) {
          return undefined as T;
        }

        return (await response.json()) as T;
      } catch (error) {
        clearTimeout(timeoutId);

        // If this is an ApiClientError (4xx), don't retry — rethrow immediately
        if (error instanceof ApiClientError) {
          throw error;
        }

        // AbortError = timeout, TypeError = network failure — both are retriable
        if (error instanceof DOMException && error.name === 'AbortError') {
          lastError = new Error('Request timed out');
          if (attempt < maxRetries) continue;
          throw lastError;
        }

        if (error instanceof TypeError) {
          // Network error (fetch throws TypeError for network failures)
          lastError = error;
          if (attempt < maxRetries) continue;
          throw lastError;
        }

        // Any other unexpected error — don't retry
        throw error;
      }
    }

    // Should not reach here, but safety net
    throw lastError;
  }
}

export const apiClient = new ApiClient(BASE_URL);
