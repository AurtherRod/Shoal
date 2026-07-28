/**
 * HetznerConnector - HTTP client for the Hetzner Cloud API.
 *
 * Implements retry logic for rate limiting (429) and server errors (5xx),
 * Bearer token authentication, and 30-second request timeouts.
 */

import {
  HetznerServerCreateParams,
  HetznerServerResponse,
  HetznerActionResponse,
  HetznerConnectorConfig,
} from '../types/server';
import { HetznerApiError } from '../utils/errors';

const DEFAULT_BASE_URL = 'https://api.hetzner.cloud/v1';
const DEFAULT_TIMEOUT_MS = 30000;
const MAX_5XX_RETRIES = 3;
const BACKOFF_DELAYS_MS = [1000, 2000, 4000];
const DEFAULT_RETRY_AFTER_S = 60;

export class HetznerConnector {
  private readonly apiToken: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: HetznerConnectorConfig) {
    this.apiToken = config.apiToken;
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /**
   * Create a new Hetzner Cloud server.
   * POST /servers
   */
  async createServer(params: HetznerServerCreateParams): Promise<HetznerServerResponse> {
    const response = await this.request<{ server: HetznerServerResponse }>('POST', '/servers', params);
    return response.server;
  }

  /**
   * Get details of a Hetzner Cloud server.
   * GET /servers/{id}
   */
  async getServer(serverId: number): Promise<HetznerServerResponse> {
    const response = await this.request<{ server: HetznerServerResponse }>('GET', `/servers/${serverId}`);
    return response.server;
  }

  /**
   * Delete a Hetzner Cloud server.
   * DELETE /servers/{id}
   */
  async deleteServer(serverId: number): Promise<HetznerActionResponse> {
    const response = await this.request<HetznerActionResponse>('DELETE', `/servers/${serverId}`);
    return response;
  }

  /**
   * Execute a power action on a server.
   * POST /servers/{id}/actions/{action}
   */
  async powerAction(
    serverId: number,
    action: 'poweron' | 'poweroff' | 'shutdown',
  ): Promise<HetznerActionResponse> {
    const response = await this.request<HetznerActionResponse>(
      'POST',
      `/servers/${serverId}/actions/${action}`,
    );
    return response;
  }

  /**
   * Core request method with timeout, 429 retry, and 5xx exponential backoff.
   */
  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.executeWithRetry<T>(method, path, body);
  }

  private async executeWithRetry<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= MAX_5XX_RETRIES; attempt++) {
      try {
        const response = await this.fetchWithTimeout(method, path, body);

        // Success
        if (response.ok) {
          const data = await response.json();
          return data as T;
        }

        const status = response.status;

        // HTTP 429 - Rate limited: retry once after Retry-After delay
        if (status === 429) {
          const retryAfter = this.parseRetryAfter(response);
          await this.sleep(retryAfter * 1000);

          // Single retry for 429
          const retryResponse = await this.fetchWithTimeout(method, path, body);
          if (retryResponse.ok) {
            const data = await retryResponse.json();
            return data as T;
          }

          const errorBody = await this.safeReadBody(retryResponse);
          throw new HetznerApiError(
            `Hetzner API rate limit exceeded after retry: ${retryResponse.status}`,
            { status: retryResponse.status, body: errorBody, path },
          );
        }

        // HTTP 4xx (non-429) - Propagate immediately without retry
        if (status >= 400 && status < 500) {
          const errorBody = await this.safeReadBody(response);
          throw new HetznerApiError(
            `Hetzner API client error: ${status}`,
            { status, body: errorBody, path },
          );
        }

        // HTTP 5xx - Exponential backoff retry
        if (status >= 500) {
          const errorBody = await this.safeReadBody(response);
          lastError = new HetznerApiError(
            `Hetzner API server error: ${status}`,
            { status, body: errorBody, path, attempt },
          );

          // If we haven't exhausted retries, wait and retry
          if (attempt < MAX_5XX_RETRIES) {
            await this.sleep(BACKOFF_DELAYS_MS[attempt]);
            continue;
          }

          // All retries exhausted
          throw lastError;
        }

        // Unexpected status code
        const errorBody = await this.safeReadBody(response);
        throw new HetznerApiError(
          `Hetzner API unexpected status: ${status}`,
          { status, body: errorBody, path },
        );
      } catch (error) {
        // If it's already a HetznerApiError, don't wrap it again for 4xx/429 cases
        if (error instanceof HetznerApiError) {
          throw error;
        }

        // Handle timeout/network errors
        if (error instanceof Error && error.name === 'AbortError') {
          lastError = new HetznerApiError(
            `Hetzner API request timed out after ${this.timeoutMs}ms`,
            { path, timeout: this.timeoutMs, attempt },
          );
        } else {
          lastError = new HetznerApiError(
            `Hetzner API network error: ${error instanceof Error ? error.message : String(error)}`,
            { path, attempt },
          );
        }

        // For network/timeout errors during 5xx retry loop, continue retrying
        if (attempt < MAX_5XX_RETRIES) {
          await this.sleep(BACKOFF_DELAYS_MS[attempt]);
          continue;
        }

        throw lastError;
      }
    }

    // Should not be reached, but TypeScript needs it
    throw lastError ?? new HetznerApiError('Hetzner API request failed', { path });
  }

  /**
   * Execute a fetch with AbortController timeout.
   */
  private async fetchWithTimeout(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = `${this.baseUrl}${path}`;
      const headers: Record<string, string> = {
        'Authorization': `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json',
      };

      const options: RequestInit = {
        method,
        headers,
        signal: controller.signal,
      };

      if (body !== undefined && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
        options.body = JSON.stringify(body);
      }

      return await fetch(url, options);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parse the Retry-After header value, defaulting to 60 seconds.
   */
  private parseRetryAfter(response: Response): number {
    const retryAfterHeader = response.headers.get('Retry-After');
    if (!retryAfterHeader) {
      return DEFAULT_RETRY_AFTER_S;
    }

    const parsed = parseInt(retryAfterHeader, 10);
    if (isNaN(parsed) || parsed <= 0) {
      return DEFAULT_RETRY_AFTER_S;
    }

    return parsed;
  }

  /**
   * Safely read response body as text for error reporting.
   */
  private async safeReadBody(response: Response): Promise<string> {
    try {
      return await response.text();
    } catch {
      return '';
    }
  }

  /**
   * Sleep utility for retry delays.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
