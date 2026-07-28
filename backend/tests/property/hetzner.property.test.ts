import fc from 'fast-check';
import { HetznerConnector } from '../../src/connectors/hetznerConnector';
import { HetznerServerCreateParams } from '../../src/types/server';
import { HetznerApiError } from '../../src/utils/errors';

/**
 * Property-based tests for HetznerConnector.
 * Feature: hetzner-server-provisioning
 */

// --- Shared Arbitraries ---

/** Arbitrary for valid Hetzner server IDs (positive integers) */
const serverIdArb = fc.integer({ min: 1, max: 999999999 });

/** Arbitrary for valid IPv4 addresses */
const ipv4Arb = fc.tuple(
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

/** Arbitrary for valid IPv6 addresses (simplified representation) */
const ipv6Arb = fc.array(
  fc.integer({ min: 0, max: 0xffff }).map(n => n.toString(16)),
  { minLength: 8, maxLength: 8 },
).map(parts => parts.join(':'));

/** Arbitrary for Hetzner server status values */
const serverStatusArb = fc.constantFrom(
  'running', 'initializing', 'starting', 'stopping', 'off',
  'deleting', 'rebuilding', 'migrating', 'unknown',
);

/** Arbitrary for server type names */
const serverTypeNameArb = fc.stringOf(
  fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
  { minLength: 2, maxLength: 20 },
);

/** Arbitrary for server names */
const serverNameArb = fc.stringOf(
  fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
  { minLength: 3, maxLength: 50 },
);

describe('HetznerConnector Property Tests', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  /**
   * Feature: hetzner-server-provisioning, Property 4: Bearer token authentication on all requests
   *
   * For any request made by the HetznerConnector to the Hetzner Cloud API,
   * the request SHALL include an `Authorization: Bearer {token}` header
   * where token equals the configured HETZNER_API_TOKEN.
   *
   * **Validates: Requirements 2.1**
   */
  describe('Feature: hetzner-server-provisioning, Property 4: Bearer token authentication on all requests', () => {
    // Generator for arbitrary API tokens (non-empty strings with typical token characters)
    const apiTokenArb = fc.stringOf(
      fc.constantFrom(
        ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'.split('')
      ),
      { minLength: 10, maxLength: 64 }
    );

    // Generator for arbitrary server creation params
    const createParamsArb = fc.record({
      name: serverNameArb,
      server_type: fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21'),
      image: fc.constantFrom('ubuntu-22.04', 'ubuntu-20.04', 'debian-12'),
      location: fc.constantFrom('nbg1', 'fsn1', 'hel1', 'ash'),
      ssh_keys: fc.array(
        fc.stringOf(
          fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-_'.split('')),
          { minLength: 3, maxLength: 15 }
        ),
        { minLength: 1, maxLength: 3 }
      ),
    });

    // Generator for power actions
    const powerActionArb = fc.constantFrom('poweron', 'poweroff', 'shutdown') as fc.Arbitrary<'poweron' | 'poweroff' | 'shutdown'>;

    /**
     * Helper: set up mock fetch to return a successful response and capture request details
     */
    function setupSuccessFetch(responseBody: unknown): { calls: { url: string; options: RequestInit }[] } {
      const calls: { url: string; options: RequestInit }[] = [];
      global.fetch = jest.fn().mockImplementation(async (url: string | URL | Request, options?: RequestInit) => {
        calls.push({ url: url.toString(), options: options ?? {} });
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: async () => responseBody,
          text: async () => JSON.stringify(responseBody),
        };
      });
      return { calls };
    }

    it('createServer sends Bearer token matching configured HETZNER_API_TOKEN', async () => {
      await fc.assert(
        fc.asyncProperty(apiTokenArb, createParamsArb, async (token, params) => {
          const { calls } = setupSuccessFetch({
            server: {
              id: 12345,
              name: params.name,
              status: 'initializing',
              public_net: { ipv4: { ip: '1.2.3.4' }, ipv6: { ip: '2001:db8::1' } },
              server_type: { name: params.server_type },
            },
          });

          const connector = new HetznerConnector({ apiToken: token });
          await connector.createServer(params);

          expect(calls.length).toBeGreaterThanOrEqual(1);
          for (const call of calls) {
            const headers = call.options.headers as Record<string, string>;
            expect(headers).toBeDefined();
            expect(headers['Authorization']).toBe(`Bearer ${token}`);
          }
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('getServer sends Bearer token matching configured HETZNER_API_TOKEN', async () => {
      await fc.assert(
        fc.asyncProperty(apiTokenArb, serverIdArb, async (token, serverId) => {
          const { calls } = setupSuccessFetch({
            server: {
              id: serverId,
              name: 'test-server',
              status: 'running',
              public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '2001:db8::2' } },
              server_type: { name: 'cx22' },
            },
          });

          const connector = new HetznerConnector({ apiToken: token });
          await connector.getServer(serverId);

          expect(calls.length).toBeGreaterThanOrEqual(1);
          for (const call of calls) {
            const headers = call.options.headers as Record<string, string>;
            expect(headers).toBeDefined();
            expect(headers['Authorization']).toBe(`Bearer ${token}`);
          }
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('deleteServer sends Bearer token matching configured HETZNER_API_TOKEN', async () => {
      await fc.assert(
        fc.asyncProperty(apiTokenArb, serverIdArb, async (token, serverId) => {
          const { calls } = setupSuccessFetch({
            action: { id: 1, status: 'running', progress: 0 },
          });

          const connector = new HetznerConnector({ apiToken: token });
          await connector.deleteServer(serverId);

          expect(calls.length).toBeGreaterThanOrEqual(1);
          for (const call of calls) {
            const headers = call.options.headers as Record<string, string>;
            expect(headers).toBeDefined();
            expect(headers['Authorization']).toBe(`Bearer ${token}`);
          }
        }),
        { numRuns: 100 }
      );
    }, 30000);

    it('powerAction sends Bearer token matching configured HETZNER_API_TOKEN', async () => {
      await fc.assert(
        fc.asyncProperty(apiTokenArb, serverIdArb, powerActionArb, async (token, serverId, action) => {
          const { calls } = setupSuccessFetch({
            action: { id: 2, status: 'running', progress: 0 },
          });

          const connector = new HetznerConnector({ apiToken: token });
          await connector.powerAction(serverId, action);

          expect(calls.length).toBeGreaterThanOrEqual(1);
          for (const call of calls) {
            const headers = call.options.headers as Record<string, string>;
            expect(headers).toBeDefined();
            expect(headers['Authorization']).toBe(`Bearer ${token}`);
          }
        }),
        { numRuns: 100 }
      );
    }, 30000);
  });

  /**
   * Property 5: Server creation request parameter completeness
   *
   * For any server creation call, the HetznerConnector SHALL send a request body
   * containing name, server_type, image, location, and ssh_keys fields, and SHALL
   * return the server's ID, IPv4, and IPv6 from the response.
   *
   * Tag: Feature: hetzner-server-provisioning, Property 5: Server creation request parameter completeness
   *
   * **Validates: Requirements 2.2**
   */
  describe('Feature: hetzner-server-provisioning, Property 5: Server creation request parameter completeness', () => {
    // Arbitrary generators for server creation params
    const serverNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 1, maxLength: 63 }
    );

    const serverTypeValArb = fc.constantFrom('cx11', 'cx21', 'cx22', 'cx31', 'cx41', 'cpx11', 'cpx21');

    const imageArb = fc.constantFrom('ubuntu-22.04', 'ubuntu-20.04', 'debian-11', 'debian-12', 'fedora-38');

    const locationArb = fc.constantFrom('nbg1', 'fsn1', 'hel1', 'ash', 'hil');

    const sshKeyArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-_'.split('')),
      { minLength: 1, maxLength: 30 }
    );

    const sshKeysArb = fc.array(sshKeyArb, { minLength: 1, maxLength: 5 });

    const serverCreateParamsArb: fc.Arbitrary<HetznerServerCreateParams> = fc.record({
      name: serverNameArb,
      server_type: serverTypeValArb,
      image: imageArb,
      location: locationArb,
      ssh_keys: sshKeysArb,
    });

    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 })
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    const ipv6Arb = fc.tuple(
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 })
    ).map(([a, b, c, d]) => `${a}:${b}:${c}:${d}::1`);

    const serverIdArb = fc.integer({ min: 1, max: 999999999 });

    it('sends all required fields in request body and returns id, ipv4, ipv6 from response', async () => {
      const originalFetch = global.fetch;

      await fc.assert(
        fc.asyncProperty(
          serverCreateParamsArb,
          serverIdArb,
          ipv4Arb,
          ipv6Arb,
          serverTypeValArb,
          async (params, serverId, ipv4, ipv6, responseServerType) => {
            let capturedBody: Record<string, unknown> | null = null;
            let capturedUrl: string | null = null;
            let capturedMethod: string | null = null;

            // Mock global fetch to intercept the POST /servers request
            global.fetch = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
              capturedUrl = typeof input === 'string' ? input : input.toString();
              capturedMethod = init?.method ?? 'GET';
              if (init?.body) {
                capturedBody = JSON.parse(init.body as string);
              }

              return new Response(
                JSON.stringify({
                  server: {
                    id: serverId,
                    name: params.name,
                    status: 'initializing',
                    public_net: {
                      ipv4: { ip: ipv4 },
                      ipv6: { ip: ipv6 },
                    },
                    server_type: { name: responseServerType },
                  },
                }),
                {
                  status: 201,
                  headers: { 'Content-Type': 'application/json' },
                }
              );
            }) as jest.Mock;

            try {
              const connector = new HetznerConnector({
                apiToken: 'test-token',
                baseUrl: 'https://api.hetzner.cloud/v1',
                timeoutMs: 30000,
              });

              const result = await connector.createServer(params);

              // Verify the request was a POST to /servers
              expect(capturedMethod).toBe('POST');
              expect(capturedUrl).toBe('https://api.hetzner.cloud/v1/servers');

              // Verify the request body contains ALL required fields
              expect(capturedBody).not.toBeNull();
              expect(capturedBody!.name).toBe(params.name);
              expect(capturedBody!.server_type).toBe(params.server_type);
              expect(capturedBody!.image).toBe(params.image);
              expect(capturedBody!.location).toBe(params.location);
              expect(capturedBody!.ssh_keys).toEqual(params.ssh_keys);

              // Verify the connector returns id, ipv4, and ipv6 from the response
              expect(result.id).toBe(serverId);
              expect(result.public_net.ipv4.ip).toBe(ipv4);
              expect(result.public_net.ipv6.ip).toBe(ipv6);
            } finally {
              global.fetch = originalFetch;
            }
          }
        ),
        { numRuns: 100 }
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 6: Server details response extraction
   *
   * For any server details response from the Hetzner Cloud API, the HetznerConnector
   * SHALL return the server's status, IPv4 address, IPv6 address, and server type.
   *
   * **Validates: Requirements 2.3**
   */
  describe('Feature: hetzner-server-provisioning, Property 6: Server details response extraction', () => {
    it('correctly extracts status, IPv4, IPv6, and server type from any valid server details response', async () => {
      const connector = new HetznerConnector({
        apiToken: 'test-token',
        baseUrl: 'https://api.hetzner.cloud/v1',
        timeoutMs: 30000,
      });

      await fc.assert(
        fc.asyncProperty(
          serverIdArb,
          serverStatusArb,
          ipv4Arb,
          ipv6Arb,
          serverTypeNameArb,
          serverNameArb,
          async (queryServerId, status, ipv4, ipv6, serverTypeName, name) => {
            // Build the API response matching Hetzner's GET /servers/{id} format
            const apiResponse = {
              server: {
                id: queryServerId,
                name,
                status,
                public_net: {
                  ipv4: { ip: ipv4 },
                  ipv6: { ip: ipv6 },
                },
                server_type: { name: serverTypeName },
              },
            };

            // Mock fetch to return the generated server details response
            global.fetch = jest.fn().mockResolvedValueOnce({
              ok: true,
              status: 200,
              json: async () => apiResponse,
              text: async () => JSON.stringify(apiResponse),
              headers: new Headers(),
            });

            // Call getServer with the query server ID
            const result = await connector.getServer(queryServerId);

            // Verify the connector correctly extracts status
            expect(result.status).toBe(status);

            // Verify the connector correctly extracts public_net.ipv4.ip
            expect(result.public_net.ipv4.ip).toBe(ipv4);

            // Verify the connector correctly extracts public_net.ipv6.ip
            expect(result.public_net.ipv6.ip).toBe(ipv6);

            // Verify the connector correctly extracts server_type.name
            expect(result.server_type.name).toBe(serverTypeName);

            // Verify the request was made to the correct endpoint
            const fetchCall = (global.fetch as jest.Mock).mock.calls[0];
            expect(fetchCall[0]).toBe(
              `https://api.hetzner.cloud/v1/servers/${queryServerId}`,
            );
            expect(fetchCall[1].method).toBe('GET');
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 7: Rate limit retry with correct delay
   *
   * For any HTTP 429 response with a Retry-After header value N (where N is a positive integer),
   * the HetznerConnector SHALL wait at least N seconds before retrying.
   * If Retry-After is absent, it SHALL wait 60 seconds.
   *
   * **Validates: Requirements 2.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 7: Rate limit retry with correct delay', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('waits at least N seconds before retrying when Retry-After header is N', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 120 }),
          async (retryAfterSeconds) => {
            let callCount = 0;
            let delayObserved = 0;
            let firstCallTime = 0;

            global.fetch = jest.fn().mockImplementation(async () => {
              callCount++;
              if (callCount === 1) {
                firstCallTime = Date.now();
                // Return 429 with Retry-After header
                return {
                  ok: false,
                  status: 429,
                  headers: new Headers({
                    'Retry-After': String(retryAfterSeconds),
                  }),
                  json: async () => ({}),
                  text: async () => 'Rate limited',
                };
              }
              // Second call (retry) succeeds
              delayObserved = Date.now() - firstCallTime;
              return {
                ok: true,
                status: 200,
                headers: new Headers(),
                json: async () => ({ server: { id: 123, name: 'test', status: 'running', public_net: { ipv4: { ip: '1.2.3.4' }, ipv6: { ip: '::1' } }, server_type: { name: 'cx22' } } }),
                text: async () => '',
              };
            });

            const connector = new HetznerConnector({
              apiToken: 'test-token',
              baseUrl: 'https://api.hetzner.cloud/v1',
              timeoutMs: 30000,
            });

            // Start the request (it will encounter 429 and sleep)
            const requestPromise = connector.getServer(1);

            // Advance timers past the Retry-After duration
            await jest.advanceTimersByTimeAsync(retryAfterSeconds * 1000);

            await requestPromise;

            // The connector should have made exactly 2 fetch calls
            expect(callCount).toBe(2);

            // The observed delay should be at least N seconds (in ms)
            expect(delayObserved).toBeGreaterThanOrEqual(retryAfterSeconds * 1000);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('waits 60 seconds before retrying when Retry-After header is absent', async () => {
      const DEFAULT_RETRY_AFTER = 60;
      let callCount = 0;
      let delayObserved = 0;
      let firstCallTime = 0;

      global.fetch = jest.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          firstCallTime = Date.now();
          // Return 429 without Retry-After header
          return {
            ok: false,
            status: 429,
            headers: new Headers({}),
            json: async () => ({}),
            text: async () => 'Rate limited',
          };
        }
        // Second call (retry) succeeds
        delayObserved = Date.now() - firstCallTime;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ server: { id: 456, name: 'test-server', status: 'running', public_net: { ipv4: { ip: '5.6.7.8' }, ipv6: { ip: '::2' } }, server_type: { name: 'cx22' } } }),
          text: async () => '',
        };
      });

      const connector = new HetznerConnector({
        apiToken: 'test-token',
        baseUrl: 'https://api.hetzner.cloud/v1',
        timeoutMs: 30000,
      });

      const requestPromise = connector.getServer(2);

      // Advance timers past the default 60s retry period
      await jest.advanceTimersByTimeAsync(DEFAULT_RETRY_AFTER * 1000);

      await requestPromise;

      // The connector should have made exactly 2 fetch calls
      expect(callCount).toBe(2);

      // The observed delay should be at least 60 seconds (default)
      expect(delayObserved).toBeGreaterThanOrEqual(DEFAULT_RETRY_AFTER * 1000);
    }, 120000);
  });

  /**
   * Property 8: Exponential backoff on 5xx errors
   * For any HTTP 5xx error response, the HetznerConnector SHALL retry up to 3 times
   * with delays of at least 1s, 2s, and 4s respectively, and propagate the error
   * if all retries fail.
   *
   * **Validates: Requirements 2.7**
   *
   * Tag: Feature: hetzner-server-provisioning, Property 8: Exponential backoff on 5xx errors
   */
  describe('Feature: hetzner-server-provisioning, Property 8: Exponential backoff on 5xx errors', () => {
    let originalFetch: typeof global.fetch;

    beforeEach(() => {
      originalFetch = global.fetch;
      jest.useFakeTimers();
    });

    afterEach(() => {
      global.fetch = originalFetch;
      jest.useRealTimers();
    });

    it('retries 3 times with exponential backoff and throws HetznerApiError after all retries exhausted', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 500, max: 599 }),
          async (statusCode) => {
            let fetchCallCount = 0;

            // Mock global fetch to always return the given 5xx status code
            global.fetch = jest.fn().mockImplementation(async () => {
              fetchCallCount++;
              return {
                ok: false,
                status: statusCode,
                headers: new Headers(),
                json: async () => ({ error: { message: `Server error ${statusCode}` } }),
                text: async () => `Server error ${statusCode}`,
              };
            });

            const connector = new HetznerConnector({
              apiToken: 'test-token',
              baseUrl: 'https://api.hetzner.cloud/v1',
              timeoutMs: 30000,
            });

            // Start the request and capture rejection to avoid unhandled promise warnings
            let thrownError: any = null;
            const resultPromise = connector.getServer(12345).catch((e) => {
              thrownError = e;
            });

            // Advance through all backoff delays: 1s + 2s + 4s = 7s total
            await jest.advanceTimersByTimeAsync(7000);

            // Wait for the promise to settle
            await resultPromise;

            // Verify exactly 4 fetch calls (1 initial + 3 retries)
            expect(fetchCallCount).toBe(4);

            // Verify HetznerApiError is thrown
            expect(thrownError).not.toBeNull();
            expect(thrownError.name).toBe('HetznerApiError');
            expect(thrownError.message).toContain(`${statusCode}`);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('respects minimum backoff delays of 1s, 2s, and 4s between retries', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 500, max: 599 }),
          async (statusCode) => {
            // Mock global fetch to always return the given 5xx status code
            const mockFetch = jest.fn().mockImplementation(async () => {
              return {
                ok: false,
                status: statusCode,
                headers: new Headers(),
                json: async () => ({ error: { message: `Error ${statusCode}` } }),
                text: async () => `Error ${statusCode}`,
              };
            });
            global.fetch = mockFetch;

            const connector = new HetznerConnector({
              apiToken: 'test-token',
              baseUrl: 'https://api.hetzner.cloud/v1',
              timeoutMs: 30000,
            });

            // Capture rejection to avoid unhandled promise warnings
            let thrownError: any = null;
            const resultPromise = connector.getServer(99).catch((e) => {
              thrownError = e;
            });

            // After initial call, less than 1000ms should NOT trigger retry
            await jest.advanceTimersByTimeAsync(999);
            expect(mockFetch).toHaveBeenCalledTimes(1);

            // At 1000ms, first retry fires
            await jest.advanceTimersByTimeAsync(1);
            expect(mockFetch).toHaveBeenCalledTimes(2);

            // Less than 2000ms more should NOT trigger second retry
            await jest.advanceTimersByTimeAsync(1999);
            expect(mockFetch).toHaveBeenCalledTimes(2);

            // At 2000ms, second retry fires
            await jest.advanceTimersByTimeAsync(1);
            expect(mockFetch).toHaveBeenCalledTimes(3);

            // Less than 4000ms more should NOT trigger third retry
            await jest.advanceTimersByTimeAsync(3999);
            expect(mockFetch).toHaveBeenCalledTimes(3);

            // At 4000ms, third retry fires
            await jest.advanceTimersByTimeAsync(1);
            expect(mockFetch).toHaveBeenCalledTimes(4);

            // Wait for the promise to settle
            await resultPromise;

            // Verify error was thrown
            expect(thrownError).not.toBeNull();
            expect(thrownError.name).toBe('HetznerApiError');
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Property 9: No retry on non-429 client errors
   *
   * For any HTTP 4xx error response (excluding 429), the HetznerConnector SHALL
   * immediately propagate the error without any retry attempts.
   *
   * **Validates: Requirements 2.8**
   *
   * Tag: Feature: hetzner-server-provisioning, Property 9: No retry on non-429 client errors
   */
  describe('Feature: hetzner-server-provisioning, Property 9: No retry on non-429 client errors', () => {
    /** Arbitrary for 4xx status codes excluding 429 */
    const non429ClientErrorArb = fc.integer({ min: 400, max: 499 }).filter(code => code !== 429);

    beforeEach(() => {
      jest.useRealTimers();
    });

    it('immediately propagates any non-429 4xx error without retrying', async () => {
      await fc.assert(
        fc.asyncProperty(
          non429ClientErrorArb,
          async (statusCode) => {
            let fetchCallCount = 0;

            // Mock global fetch to return the given 4xx status code
            global.fetch = jest.fn().mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
              fetchCallCount++;
              return new Response(
                JSON.stringify({ error: { message: `Client error ${statusCode}` } }),
                {
                  status: statusCode,
                  headers: { 'Content-Type': 'application/json' },
                },
              );
            });

            const connector = new HetznerConnector({
              apiToken: 'test-token',
              baseUrl: 'https://api.hetzner.cloud/v1',
              timeoutMs: 30000,
            });

            let thrownError: any = null;
            try {
              await connector.getServer(12345);
            } catch (e) {
              thrownError = e;
            }

            // Verify exactly 1 fetch call was made (no retries)
            expect(fetchCallCount).toBe(1);

            // Verify HetznerApiError is thrown immediately
            expect(thrownError).not.toBeNull();
            expect(thrownError.name).toBe('HetznerApiError');
            expect(thrownError.message).toContain(`${statusCode}`);
          },
        ),
        { numRuns: 100 },
      );
    }, 30000);
  });
});



/**
 * Property-based tests for ProvisioningService.
 * Feature: hetzner-server-provisioning
 */
describe('ProvisioningService Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 3: Provisioning error recording
   *
   * For any error response from the Hetzner Cloud API during server creation,
   * the ProvisioningService SHALL store the error reason in the Server_Record
   * and set status to "error".
   *
   * **Validates: Requirements 1.5**
   */
  describe('Feature: hetzner-server-provisioning, Property 3: Provisioning error recording', () => {
    it('stores error reason in Server_Record and sets status to "error" for any Hetzner API error during creation', async () => {
      // Arbitrary for non-empty error messages from Hetzner API
      const errorMessageArb = fc.string({ minLength: 1, maxLength: 500 });

      await fc.assert(
        fc.asyncProperty(errorMessageArb, async (errorMessage) => {
          // Track all database queries to capture the UPDATE that sets error status
          const capturedQueries: { text: string; params: unknown[] }[] = [];

          // Mock database query function
          const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
            capturedQueries.push({ text, params: params ?? [] });

            // SELECT workspace slug
            if (text.includes('SELECT slug FROM workspaces')) {
              return { rows: [{ slug: 'test-workspace' }] };
            }

            // INSERT Server_Record
            if (text.includes('INSERT INTO hetzner_servers')) {
              return { rows: [{ id: 'server-uuid-123' }] };
            }

            // UPDATE setting error status
            if (text.includes('UPDATE hetzner_servers') && text.includes('error')) {
              return { rows: [], rowCount: 1 };
            }

            // SELECT by id (getServerById check in catch block)
            if (text.includes('SELECT') && text.includes('FROM hetzner_servers WHERE id')) {
              return { rows: [{ id: 'server-uuid-123', status: 'provisioning' }] };
            }

            return { rows: [], rowCount: 0 };
          });

          // Replace database module with mock
          jest.resetModules();
          jest.doMock('../../src/config/database', () => ({
            query: mockQuery,
            pool: { query: mockQuery },
          }));

          // Import after mocking
          const { ProvisioningService } = await import('../../src/services/provisioningService');
          const { HetznerApiError: HetznerApiErrorClass } = await import('../../src/utils/errors');

          // Create a mock HetznerConnector that throws an error on createServer
          const mockHetznerConnector = {
            createServer: jest.fn().mockRejectedValue(
              new HetznerApiErrorClass(errorMessage)
            ),
            getServer: jest.fn(),
            deleteServer: jest.fn(),
            powerAction: jest.fn(),
          };

          // Create a mock BootstrapService (should not be called)
          const mockBootstrapService = {
            bootstrapServer: jest.fn(),
          };

          const service = new ProvisioningService(
            mockHetznerConnector as any,
            mockBootstrapService,
          );

          // Act - provisionServer should throw because createServer fails
          let thrownError: any = null;
          try {
            await service.provisionServer('workspace-id-123', 'cx22');
          } catch (e) {
            thrownError = e;
          }

          // Assert - error was thrown
          expect(thrownError).not.toBeNull();
          expect(thrownError.name).toBe('HetznerApiError');
          expect(thrownError.message).toBe(errorMessage);

          // Assert - the UPDATE query sets status to "error" and stores error_output
          const errorUpdateQuery = capturedQueries.find(
            (q) => q.text.includes('UPDATE hetzner_servers') &&
                   q.text.includes("status = 'error'") &&
                   q.text.includes('error_output')
          );

          expect(errorUpdateQuery).toBeDefined();
          // The error_output param should contain the error message
          const errorOutputParam = errorUpdateQuery!.params.find(
            (p) => typeof p === 'string' && p.includes(errorMessage)
          );
          expect(errorOutputParam).toBeDefined();
        }),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 1: Server name format derivation
   *
   * For any workspace slug, the server name passed to the Hetzner Cloud API SHALL
   * follow the format `{workspace_slug}-server`, and the Server_Record SHALL be
   * linked to the correct workspace_id.
   *
   * **Validates: Requirements 1.1, 1.2**
   */
  describe('Feature: hetzner-server-provisioning, Property 1: Server name format derivation', () => {
    /** Arbitrary for workspace slugs (lowercase alphanumeric + hyphens, realistic lengths) */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 3, maxLength: 40 },
    );

    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for server types */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21');

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('passes name as {workspace_slug}-server to HetznerConnector.createServer() and INSERTs with correct workspace_id', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceSlugArb,
          workspaceIdArb,
          serverTypeArb,
          async (workspaceSlug, workspaceId, serverType) => {
            // Track database queries
            const capturedQueries: { text: string; params: unknown[] }[] = [];
            let capturedCreateParams: any = null;

            // Mock database query
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              capturedQueries.push({ text, params: params ?? [] });

              // SELECT workspace slug
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }

              // INSERT into hetzner_servers
              if (text.includes('INSERT INTO hetzner_servers')) {
                return { rows: [{ id: 'generated-server-uuid' }] };
              }

              // UPDATE hetzner_servers with hetzner_server_id, IPs, status
              if (text.includes('UPDATE hetzner_servers') && text.includes('hetzner_server_id')) {
                return { rows: [], rowCount: 1 };
              }

              // UPDATE status to running
              if (text.includes('UPDATE hetzner_servers') && text.includes("status = 'running'")) {
                return { rows: [], rowCount: 1 };
              }

              // Any other UPDATE (updated_at during polling)
              if (text.includes('UPDATE hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }

              return { rows: [], rowCount: 0 };
            });

            // Set up module mocks
            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                HETZNER_SSH_KEY_NAME: 'default',
                NODE_ENV: 'test',
                DATABASE_URL: 'postgresql://localhost/test',
              },
            }));

            const { ProvisioningService } = require('../../src/services/provisioningService');

            // Mock HetznerConnector - capture the createServer params
            const mockHetznerConnector = {
              createServer: jest.fn().mockImplementation(async (params: any) => {
                capturedCreateParams = params;
                return {
                  id: 12345,
                  name: params.name,
                  status: 'initializing',
                  public_net: {
                    ipv4: { ip: '10.0.0.1' },
                    ipv6: { ip: '2001:db8::1' },
                  },
                  server_type: { name: serverType },
                };
              }),
              getServer: jest.fn().mockResolvedValue({
                id: 12345,
                name: `${workspaceSlug}-server`,
                status: 'running',
                public_net: {
                  ipv4: { ip: '10.0.0.1' },
                  ipv6: { ip: '2001:db8::1' },
                },
                server_type: { name: serverType },
              }),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            };

            // Mock BootstrapService to succeed immediately
            const mockBootstrapService = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            const service = new ProvisioningService(
              mockHetznerConnector as any,
              mockBootstrapService,
            );

            // Start provisioning and advance fake timers past the poll interval
            const provisionPromise = service.provisionServer(workspaceId, serverType);
            await jest.advanceTimersByTimeAsync(15000); // advance past the 10s poll interval
            await provisionPromise;

            // Property assertion 1: The name passed to HetznerConnector.createServer()
            // SHALL follow the format `{workspace_slug}-server`
            expect(capturedCreateParams).not.toBeNull();
            expect(capturedCreateParams.name).toBe(`${workspaceSlug}-server`);

            // Property assertion 2: The INSERT into hetzner_servers includes the correct workspace_id
            const insertQuery = capturedQueries.find(
              (q) => q.text.includes('INSERT INTO hetzner_servers')
            );
            expect(insertQuery).toBeDefined();
            // workspace_id is the first param in the INSERT
            expect(insertQuery!.params[0]).toBe(workspaceId);

            // Also verify the server_name in the INSERT matches the format
            expect(insertQuery!.params[1]).toBe(`${workspaceSlug}-server`);

            // Cleanup
            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 120000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 2: Hetzner response data round-trip
   *
   * For any successful Hetzner Cloud API server creation response containing a server ID,
   * IPv4 address, and IPv6 address, the ProvisioningService SHALL persist all three values
   * in the Server_Record such that querying the record returns the same values.
   *
   * **Validates: Requirements 1.3**
   */
  describe('Feature: hetzner-server-provisioning, Property 2: Hetzner response data round-trip', () => {
    /** Arbitrary for valid Hetzner server IDs (positive integers) */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for valid IPv4 addresses */
    const ipv4AddressArb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for valid IPv6 addresses */
    const ipv6AddressArb = fc.array(
      fc.integer({ min: 0, max: 0xffff }).map(n => n.toString(16)),
      { minLength: 8, maxLength: 8 },
    ).map(parts => parts.join(':'));

    /** Arbitrary for server types */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21');

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.resetModules();
    });

    it('persists hetzner_server_id, ipv4_address, and ipv6_address from API response such that the UPDATE query stores the exact same values', async () => {
      await fc.assert(
        fc.asyncProperty(
          hetznerServerIdArb,
          ipv4AddressArb,
          ipv6AddressArb,
          serverTypeArb,
          async (hetznerServerId, ipv4, ipv6, serverType) => {
            // Track database calls for verification
            const dbCalls: Array<{ text: string; params: unknown[] }> = [];
            const mockServerId = 'mock-uuid-server-record';

            // Mock database query to intercept UPDATE queries
            const mockQueryFn = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              dbCalls.push({ text, params: params ?? [] });

              // SELECT workspace slug
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: 'test-workspace' }] };
              }

              // INSERT into hetzner_servers
              if (text.includes('INSERT INTO hetzner_servers')) {
                return { rows: [{ id: mockServerId }] };
              }

              // UPDATE hetzner_servers with hetzner_server_id, IPs, status
              if (text.includes('UPDATE hetzner_servers') && text.includes('hetzner_server_id')) {
                return { rows: [{ id: mockServerId }], rowCount: 1 };
              }

              // UPDATE status to running
              if (text.includes('UPDATE hetzner_servers') && text.includes("status = 'running'")) {
                return { rows: [{ id: mockServerId }], rowCount: 1 };
              }

              // Any other UPDATE (updated_at during polling)
              if (text.includes('UPDATE hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }

              return { rows: [], rowCount: 0 };
            });

            // Set up module mocks and import fresh ProvisioningService
            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQueryFn,
              pool: { query: mockQueryFn },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                HETZNER_SSH_KEY_NAME: 'default',
                NODE_ENV: 'test',
                DATABASE_URL: 'postgresql://localhost/test',
              },
            }));

            const { ProvisioningService } = require('../../src/services/provisioningService');

            // Mock the HetznerConnector.createServer() to return the generated values
            const mockHetznerConnector = {
              createServer: jest.fn().mockResolvedValue({
                id: hetznerServerId,
                name: 'test-workspace-server',
                status: 'initializing',
                public_net: {
                  ipv4: { ip: ipv4 },
                  ipv6: { ip: ipv6 },
                },
                server_type: { name: serverType },
              }),
              // Mock pollUntilRunning behavior: getServer returns 'running' immediately
              getServer: jest.fn().mockResolvedValue({
                id: hetznerServerId,
                name: 'test-workspace-server',
                status: 'running',
                public_net: {
                  ipv4: { ip: ipv4 },
                  ipv6: { ip: ipv6 },
                },
                server_type: { name: serverType },
              }),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            };

            // Mock BootstrapService to succeed
            const mockBootstrapService = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            const service = new ProvisioningService(
              mockHetznerConnector as any,
              mockBootstrapService,
            );

            // Start provisioning (will sleep 10s in pollUntilRunning before checking)
            const resultPromise = service.provisionServer('workspace-uuid-123', serverType);

            // Advance fake timers past the poll interval so pollUntilRunning completes
            await jest.advanceTimersByTimeAsync(10000);

            const result = await resultPromise;

            // Verify the ProvisionServerResult contains the exact same values from the API response
            expect(result.hetznerServerId).toBe(hetznerServerId);
            expect(result.ipv4Address).toBe(ipv4);
            expect(result.ipv6Address).toBe(ipv6);

            // Verify that the UPDATE query stores the exact same values that came from the Hetzner API response
            const updateCall = dbCalls.find(
              call => call.text.includes('UPDATE hetzner_servers') && call.text.includes('hetzner_server_id')
            );
            expect(updateCall).toBeDefined();
            expect(updateCall!.params[0]).toBe(hetznerServerId); // hetzner_server_id
            expect(updateCall!.params[1]).toBe(ipv4); // ipv4_address
            expect(updateCall!.params[2]).toBe(ipv6); // ipv6_address
          },
        ),
        { numRuns: 100 },
      );
    }, 120000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 10: Lifecycle action triggers correct API call and state transition
   *
   * For any server in a valid pre-action state, when a lifecycle action (stop, start, or delete)
   * is requested, the Provisioning Service SHALL send the corresponding API call and transition
   * the Server_Record to the correct intermediate status (stopping, initializing, or deleting respectively).
   *
   * **Validates: Requirements 3.1, 3.2, 3.3**
   */
  describe('Feature: hetzner-server-provisioning, Property 10: Lifecycle action triggers correct API call and state transition', () => {
    /** Arbitrary for server UUIDs */
    const serverUuidArb = fc.uuid();

    /** Arbitrary for workspace IDs */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for Hetzner server IDs (positive integers) */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for lifecycle actions with their expected mappings */
    const lifecycleActionArb = fc.constantFrom(
      { action: 'stop', expectedApiCall: 'powerAction', expectedArgs: 'shutdown', expectedStatus: 'stopping' },
      { action: 'start', expectedApiCall: 'powerAction', expectedArgs: 'poweron', expectedStatus: 'initializing' },
      { action: 'delete', expectedApiCall: 'deleteServer', expectedArgs: null, expectedStatus: 'deleting' },
    );

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('triggers the correct API call and transitions to the correct intermediate status', async () => {
      await fc.assert(
        fc.asyncProperty(
          lifecycleActionArb,
          serverUuidArb,
          workspaceIdArb,
          hetznerServerIdArb,
          async (actionMapping, serverId, workspaceId, hetznerServerId) => {
            const { action, expectedApiCall, expectedArgs, expectedStatus } = actionMapping;

            // Track captured UPDATE queries to verify status transition
            const capturedUpdates: { text: string; params: unknown[] }[] = [];

            // Create mock server record in a valid pre-action state
            const serverRecord = {
              id: serverId,
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'test-server',
              ipv4_address: '10.0.0.1',
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            // Mock database query
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              if (text.includes('UPDATE hetzner_servers')) {
                capturedUpdates.push({ text, params: params ?? [] });
                return { rows: [], rowCount: 1 };
              }
              if (text.includes('DELETE')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock connector - track calls
            // For startServer, getServer returns 'running' immediately to pass pollUntilRunning
            const mockConnector = {
              createServer: jest.fn(),
              getServer: jest.fn().mockResolvedValue({
                id: hetznerServerId,
                name: 'test-server',
                status: 'running',
                public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '2001:db8::1' } },
                server_type: { name: 'cx22' },
              }),
              deleteServer: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
              powerAction: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
            } as any;

            const mockBootstrap = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            // Get a fresh ProvisioningService
            let service: any;
            jest.isolateModules(() => {
              jest.doMock('../../src/config/database', () => ({ query: mockQuery }));
              jest.doMock('../../src/config/env', () => ({
                env: {
                  HETZNER_API_TOKEN: 'test-token',
                  HETZNER_DEFAULT_LOCATION: 'nbg1',
                  HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                  HETZNER_SSH_KEY_NAME: 'default',
                  HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                  NODE_ENV: 'test',
                  DATABASE_URL: 'postgresql://localhost/test',
                },
              }));
              const { ProvisioningService } = require('../../src/services/provisioningService');
              service = new ProvisioningService(mockConnector, mockBootstrap);
            });

            // Execute the lifecycle action
            let actionPromise: Promise<any>;
            if (action === 'stop') {
              actionPromise = service.stopServer(serverId);
            } else if (action === 'start') {
              actionPromise = service.startServer(serverId);
            } else {
              actionPromise = service.deleteServer(serverId);
            }

            // For startServer, advance timers to let pollUntilRunning's sleep resolve
            if (action === 'start') {
              await jest.advanceTimersByTimeAsync(15000);
            }

            await actionPromise;

            // Verify the correct API call was made
            if (expectedApiCall === 'powerAction') {
              expect(mockConnector.powerAction).toHaveBeenCalledWith(hetznerServerId, expectedArgs);
            } else if (expectedApiCall === 'deleteServer') {
              expect(mockConnector.deleteServer).toHaveBeenCalledWith(hetznerServerId);
            }

            // Verify the status was transitioned to the correct intermediate status
            const statusUpdate = capturedUpdates.find(
              (u) => u.text.includes(`status = '${expectedStatus}'`)
            );
            expect(statusUpdate).toBeDefined();

            // Cleanup
            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 120000);
  });
});





/**
 * Feature: hetzner-server-provisioning, Property 11: Action locking prevents concurrent operations
 *
 * For any server with an in-progress action, a subsequent stop, start, or delete
 * request on the same server SHALL be rejected until the first action completes
 * or 5 minutes elapse.
 *
 * **Validates: Requirements 3.4**
 */
describe('ProvisioningService Property Tests', () => {
  describe('Feature: hetzner-server-provisioning, Property 11: Action locking prevents concurrent operations', () => {
    /** Arbitrary for lifecycle actions */
    const lifecycleActionArb = fc.constantFrom('stop', 'start', 'delete') as fc.Arbitrary<'stop' | 'start' | 'delete'>;

    /** Arbitrary for pairs of lifecycle actions (first held, second attempted) */
    const actionPairArb = fc.tuple(lifecycleActionArb, lifecycleActionArb);

    /** Arbitrary for server IDs (UUIDs) */
    const serverIdArb = fc.uuid();

    it('rejects a second action while a first action lock is held on the same server', async () => {
      await fc.assert(
        fc.asyncProperty(
          actionPairArb,
          serverIdArb,
          async ([firstAction, secondAction], serverId) => {
            const hetznerServerId = 12345;
            const workspaceId = 'ws-001';

            // Create a mock server record
            const serverRecord = {
              id: serverId,
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'test-server',
              ipv4_address: '10.0.0.1',
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            // Mock query to return the server record for lookups
            const mockQuery = jest.fn().mockImplementation(async (sql: string) => {
              if (sql.includes('SELECT') && sql.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              if (sql.includes('DELETE FROM app_instances')) {
                return { rows: [], rowCount: 0 };
              }
              if (sql.includes('DELETE FROM hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 1 };
            });

            // Mock connector (won't be reached for the second action)
            const mockConnector = {
              createServer: jest.fn(),
              getServer: jest.fn().mockResolvedValue({
                id: hetznerServerId,
                name: 'test-server',
                status: 'running',
                public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '2001:db8::1' } },
                server_type: { name: 'cx22' },
              }),
              deleteServer: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
              powerAction: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
            } as any;

            const mockBootstrap = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            // Get a fresh ProvisioningService instance
            let ProvisioningServiceClass: any;
            jest.isolateModules(() => {
              jest.doMock('../../src/config/database', () => ({ query: mockQuery }));
              jest.doMock('../../src/config/env', () => ({
                env: {
                  HETZNER_API_TOKEN: 'test-token',
                  HETZNER_DEFAULT_LOCATION: 'nbg1',
                  HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                  HETZNER_SSH_KEY_NAME: 'default',
                  HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                  NODE_ENV: 'test',
                  DATABASE_URL: 'postgresql://localhost/test',
                },
              }));
              ProvisioningServiceClass = require('../../src/services/provisioningService').ProvisioningService;
            });

            const service = new ProvisioningServiceClass(mockConnector, mockBootstrap);

            // Directly set an active lock to simulate an in-progress first action
            // This is a recent lock (within the 5 min timeout)
            const recentLockTime = new Date(Date.now() - 1000); // 1 second ago
            (service as any).actionLocks.set(serverId, { action: firstAction, startedAt: recentLockTime });

            // Attempt the second action — should throw ConflictError immediately
            let secondError: any = null;
            try {
              switch (secondAction) {
                case 'stop': await service.stopServer(serverId); break;
                case 'start': await service.startServer(serverId); break;
                case 'delete': await service.deleteServer(serverId); break;
              }
            } catch (e) {
              secondError = e;
            }

            // Verify the second action was rejected with ConflictError
            expect(secondError).not.toBeNull();
            expect(secondError.name).toBe('ConflictError');
            expect(secondError.message).toContain(serverId);
            expect(secondError.message).toContain(firstAction);

            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('prevents any combination of stop/start/delete while another action lock is active', async () => {
      await fc.assert(
        fc.asyncProperty(
          actionPairArb,
          serverIdArb,
          fc.integer({ min: 0, max: 299999 }), // elapsed ms within 5 min window
          async ([heldAction, attemptedAction], serverId, elapsedMs) => {
            const hetznerServerId = 54321;
            const workspaceId = 'ws-combo-test';

            const serverRecord = {
              id: serverId,
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'combo-server',
              ipv4_address: '10.0.0.5',
              ipv6_address: '2001:db8::5',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            const mockQuery = jest.fn().mockImplementation(async (sql: string) => {
              if (sql.includes('SELECT') && sql.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              return { rows: [], rowCount: 1 };
            });

            const mockConnector = {
              createServer: jest.fn(),
              getServer: jest.fn().mockResolvedValue({
                id: hetznerServerId, name: 'combo-server', status: 'running',
                public_net: { ipv4: { ip: '10.0.0.5' }, ipv6: { ip: '2001:db8::5' } },
                server_type: { name: 'cx22' },
              }),
              deleteServer: jest.fn().mockResolvedValue({ action: { id: 1, status: 'success', progress: 100 } }),
              powerAction: jest.fn().mockResolvedValue({ action: { id: 1, status: 'success', progress: 100 } }),
            } as any;

            const mockBootstrap = { bootstrapServer: jest.fn().mockResolvedValue({ success: true }) };

            let ProvisioningServiceClass: any;
            jest.isolateModules(() => {
              jest.doMock('../../src/config/database', () => ({ query: mockQuery }));
              jest.doMock('../../src/config/env', () => ({
                env: {
                  HETZNER_API_TOKEN: 'test-token',
                  HETZNER_DEFAULT_LOCATION: 'nbg1',
                  HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                  HETZNER_SSH_KEY_NAME: 'default',
                  HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                  NODE_ENV: 'test',
                  DATABASE_URL: 'postgresql://localhost/test',
                },
              }));
              ProvisioningServiceClass = require('../../src/services/provisioningService').ProvisioningService;
            });

            const service = new ProvisioningServiceClass(mockConnector, mockBootstrap);

            // Set a lock that started elapsedMs ago (always within the 5-min window)
            const lockTime = new Date(Date.now() - elapsedMs);
            (service as any).actionLocks.set(serverId, { action: heldAction, startedAt: lockTime });

            // Attempt the second action — must throw ConflictError
            let error: any = null;
            try {
              switch (attemptedAction) {
                case 'stop': await service.stopServer(serverId); break;
                case 'start': await service.startServer(serverId); break;
                case 'delete': await service.deleteServer(serverId); break;
              }
            } catch (e) {
              error = e;
            }

            expect(error).not.toBeNull();
            expect(error.name).toBe('ConflictError');

            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('releases the lock after 5-minute timeout allowing new actions to proceed', async () => {
      await fc.assert(
        fc.asyncProperty(
          actionPairArb,
          serverIdArb,
          async ([firstAction, secondAction], serverId) => {
            const hetznerServerId = 99999;
            const workspaceId = 'ws-timeout-test';

            const serverRecord = {
              id: serverId,
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'timeout-server',
              ipv4_address: '10.0.0.2',
              ipv6_address: '2001:db8::2',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            const mockQuery = jest.fn().mockImplementation(async (sql: string) => {
              if (sql.includes('SELECT') && sql.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              if (sql.includes('DELETE FROM app_instances')) {
                return { rows: [], rowCount: 0 };
              }
              if (sql.includes('DELETE FROM hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 1 };
            });

            const mockConnector = {
              createServer: jest.fn(),
              getServer: jest.fn().mockResolvedValue({
                id: hetznerServerId,
                name: 'timeout-server',
                status: 'running',
                public_net: { ipv4: { ip: '10.0.0.2' }, ipv6: { ip: '2001:db8::2' } },
                server_type: { name: 'cx22' },
              }),
              deleteServer: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
              powerAction: jest.fn().mockResolvedValue({
                action: { id: 1, status: 'success', progress: 100 },
              }),
            } as any;

            const mockBootstrap = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            let ProvisioningServiceClass: any;
            jest.isolateModules(() => {
              jest.doMock('../../src/config/database', () => ({ query: mockQuery }));
              jest.doMock('../../src/config/env', () => ({
                env: {
                  HETZNER_API_TOKEN: 'test-token',
                  HETZNER_DEFAULT_LOCATION: 'nbg1',
                  HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                  HETZNER_SSH_KEY_NAME: 'default',
                  HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                  NODE_ENV: 'test',
                  DATABASE_URL: 'postgresql://localhost/test',
                },
              }));
              ProvisioningServiceClass = require('../../src/services/provisioningService').ProvisioningService;
            });

            const service = new ProvisioningServiceClass(mockConnector, mockBootstrap);

            // Manually set a stale lock that started more than 5 minutes ago
            const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000 - 1); // 5 min + 1ms ago
            (service as any).actionLocks.set(serverId, { action: firstAction, startedAt: fiveMinutesAgo });

            // Use only 'stop' or 'delete' to avoid pollUntilRunning blocking
            const actionToRun = secondAction === 'start' ? 'stop' : secondAction;

            let error: any = null;
            try {
              switch (actionToRun) {
                case 'stop': await service.stopServer(serverId); break;
                case 'delete': await service.deleteServer(serverId); break;
              }
            } catch (e) {
              error = e;
            }

            // The error should NOT be a ConflictError (lock was released due to timeout)
            if (error) {
              expect(error.name).not.toBe('ConflictError');
            }

            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 12: Lifecycle error preserves previous state
   *
   * For any API error during a lifecycle action (stop, start, or delete), the ProvisioningService
   * SHALL set status to "error" and preserve the previous server state data in the error response.
   *
   * **Validates: Requirements 3.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 12: Lifecycle error preserves previous state', () => {
    /** Arbitrary for lifecycle actions */
    const lifecycleActionArb = fc.constantFrom('stop', 'start', 'delete') as fc.Arbitrary<'stop' | 'start' | 'delete'>;

    /** Arbitrary for server IDs (UUIDs) */
    const serverIdArb = fc.uuid();

    /** Arbitrary for Hetzner server IDs */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for IPv6 addresses */
    const ipv6Arb = fc.array(
      fc.integer({ min: 0, max: 0xffff }).map(n => n.toString(16)),
      { minLength: 8, maxLength: 8 },
    ).map(parts => parts.join(':'));

    /** Arbitrary for non-empty error messages */
    const errorMessageArb = fc.string({ minLength: 1, maxLength: 500 });

    it('sets status to "error", stores error message in error_output, and preserves previous server data (ipv4, ipv6, hetzner_server_id)', async () => {
      await fc.assert(
        fc.asyncProperty(
          lifecycleActionArb,
          serverIdArb,
          hetznerServerIdArb,
          ipv4Arb,
          ipv6Arb,
          errorMessageArb,
          async (action, serverId, hetznerServerId, ipv4, ipv6, errorMessage) => {
            // Track UPDATE queries to verify error status is set
            const capturedUpdates: { text: string; params: unknown[] }[] = [];

            // Create a server record with the generated data
            const serverRecord = {
              id: serverId,
              workspace_id: 'ws-lifecycle-err',
              hetzner_server_id: hetznerServerId,
              server_name: 'lifecycle-test-server',
              ipv4_address: ipv4,
              ipv6_address: ipv6,
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            // Mock database query
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers')) {
                // Always return the server record with original data intact
                return { rows: [serverRecord] };
              }
              if (text.includes('UPDATE hetzner_servers')) {
                capturedUpdates.push({ text, params: params ?? [] });
                return { rows: [], rowCount: 1 };
              }
              if (text.includes('DELETE')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock connector — powerAction and deleteServer throw errors with the arbitrary message
            const mockConnector = {
              createServer: jest.fn(),
              getServer: jest.fn(),
              deleteServer: jest.fn().mockRejectedValue(new Error(errorMessage)),
              powerAction: jest.fn().mockRejectedValue(new Error(errorMessage)),
            } as any;

            const mockBootstrap = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            // Get a fresh ProvisioningService instance
            let service: any;
            jest.isolateModules(() => {
              jest.doMock('../../src/config/database', () => ({ query: mockQuery }));
              jest.doMock('../../src/config/env', () => ({
                env: {
                  HETZNER_API_TOKEN: 'test-token',
                  HETZNER_DEFAULT_LOCATION: 'nbg1',
                  HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                  HETZNER_SSH_KEY_NAME: 'default',
                  HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                  NODE_ENV: 'test',
                  DATABASE_URL: 'postgresql://localhost/test',
                },
              }));
              const { ProvisioningService } = require('../../src/services/provisioningService');
              service = new ProvisioningService(mockConnector, mockBootstrap);
            });

            // Execute the lifecycle action — it should throw
            let thrownError: any = null;
            try {
              if (action === 'stop') {
                await service.stopServer(serverId);
              } else if (action === 'start') {
                await service.startServer(serverId);
              } else {
                await service.deleteServer(serverId);
              }
            } catch (e) {
              thrownError = e;
            }

            // 1. The action should have thrown an error
            expect(thrownError).not.toBeNull();
            expect(thrownError.message).toBe(errorMessage);

            // 2. Verify the UPDATE query sets status to "error" and stores error_output
            const errorUpdate = capturedUpdates.find(
              (u) => u.text.includes("status = 'error'") && u.text.includes('error_output')
            );
            expect(errorUpdate).toBeDefined();

            // The error_output param should contain the error message
            const errorOutputParam = errorUpdate!.params.find(
              (p) => typeof p === 'string' && p.includes(errorMessage)
            );
            expect(errorOutputParam).toBeDefined();

            // The serverId param should be in the UPDATE query
            const serverIdParam = errorUpdate!.params.find(
              (p) => p === serverId
            );
            expect(serverIdParam).toBeDefined();

            // 3. Verify the previous server data remains intact — the server record
            // was NOT modified (no UPDATE that clears ipv4, ipv6, or hetzner_server_id)
            // The error UPDATE only changes status and error_output, NOT the server data fields.
            const dataDestroyingUpdate = capturedUpdates.find(
              (u) => u.text.includes('ipv4_address') || u.text.includes('ipv6_address') ||
                     (u.text.includes('hetzner_server_id') && u.text.includes("status = 'error'"))
            );
            expect(dataDestroyingUpdate).toBeUndefined();

            // Additional verification: The error UPDATE query should only set status and error_output
            // The format is: UPDATE hetzner_servers SET status = 'error', error_output = $1, updated_at = NOW() WHERE id = $2
            expect(errorUpdate!.text).toContain("status = 'error'");
            expect(errorUpdate!.text).toContain('error_output');
            expect(errorUpdate!.text).not.toContain('ipv4_address');
            expect(errorUpdate!.text).not.toContain('ipv6_address');

            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 120000);
  });
});

/**
 * Feature: hetzner-server-provisioning, Property 23: Initial Server_Record state
 *
 * For any newly created Server_Record, the initial status SHALL be "provisioning"
 * and hetzner_server_id, ipv4_address, and ipv6_address SHALL be NULL.
 *
 * **Validates: Requirements 7.4**
 */
describe('ProvisioningService Property Tests', () => {
  describe('Feature: hetzner-server-provisioning, Property 23: Initial Server_Record state', () => {
    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for server types */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21', 'cx11', 'cx31');

    /** Arbitrary for workspace slugs */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 3, maxLength: 40 },
    );

    it('INSERT query sets status to "provisioning" and does NOT include hetzner_server_id, ipv4_address, or ipv6_address', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          serverTypeArb,
          workspaceSlugArb,
          async (workspaceId, serverType, workspaceSlug) => {
            // Track all database queries
            const capturedQueries: { text: string; params: unknown[] }[] = [];

            // Mock database query
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              capturedQueries.push({ text, params: params ?? [] });

              // SELECT workspace slug
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }

              // INSERT into hetzner_servers
              if (text.includes('INSERT INTO hetzner_servers')) {
                return { rows: [{ id: 'generated-server-uuid' }] };
              }

              // SELECT by id (getServerById)
              if (text.includes('SELECT') && text.includes('FROM hetzner_servers WHERE id')) {
                return { rows: [{ id: 'generated-server-uuid', status: 'provisioning' }] };
              }

              // UPDATE queries
              if (text.includes('UPDATE hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }

              return { rows: [], rowCount: 0 };
            });

            // Set up module mocks
            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                HETZNER_SSH_KEY_NAME: 'default',
                NODE_ENV: 'test',
                DATABASE_URL: 'postgresql://localhost/test',
              },
            }));

            const { ProvisioningService } = require('../../src/services/provisioningService');

            // Mock HetznerConnector - createServer succeeds so we can verify both INSERT and UPDATE
            const mockHetznerConnector = {
              createServer: jest.fn().mockResolvedValue({
                id: 99999,
                name: `${workspaceSlug}-server`,
                status: 'initializing',
                public_net: {
                  ipv4: { ip: '10.0.0.1' },
                  ipv6: { ip: '2001:db8::1' },
                },
                server_type: { name: serverType },
              }),
              getServer: jest.fn().mockResolvedValue({
                id: 99999,
                name: `${workspaceSlug}-server`,
                status: 'running',
                public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '2001:db8::1' } },
                server_type: { name: serverType },
              }),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            };

            const mockBootstrapService = {
              bootstrapServer: jest.fn().mockResolvedValue({ success: true }),
            };

            const service = new ProvisioningService(
              mockHetznerConnector as any,
              mockBootstrapService,
            );

            // Use fake timers to handle poll interval
            jest.useFakeTimers();
            const provisionPromise = service.provisionServer(workspaceId, serverType);
            await jest.advanceTimersByTimeAsync(15000);
            await provisionPromise;
            jest.useRealTimers();

            // Find the INSERT query
            const insertQuery = capturedQueries.find(
              (q) => q.text.includes('INSERT INTO hetzner_servers')
            );
            expect(insertQuery).toBeDefined();

            // 1. Verify the INSERT sets status to 'provisioning'
            expect(insertQuery!.text).toContain("'provisioning'");

            // 2. Verify the INSERT does NOT include hetzner_server_id, ipv4_address, or ipv6_address columns
            const insertColumnsMatch = insertQuery!.text.match(/INSERT INTO hetzner_servers\s*\(([^)]+)\)/);
            expect(insertColumnsMatch).not.toBeNull();
            const insertColumns = insertColumnsMatch![1];
            expect(insertColumns).not.toContain('hetzner_server_id');
            expect(insertColumns).not.toContain('ipv4_address');
            expect(insertColumns).not.toContain('ipv6_address');

            // 3. Verify that hetzner_server_id, ipv4, ipv6 are only populated via an UPDATE
            //    AFTER the Hetzner API responds (i.e., after createServer is called)
            const updateWithIpsQuery = capturedQueries.find(
              (q) => q.text.includes('UPDATE hetzner_servers') &&
                     q.text.includes('hetzner_server_id') &&
                     q.text.includes('ipv4_address') &&
                     q.text.includes('ipv6_address')
            );
            expect(updateWithIpsQuery).toBeDefined();

            // Verify the UPDATE happens AFTER the INSERT (index-based ordering)
            const insertIndex = capturedQueries.indexOf(insertQuery!);
            const updateIndex = capturedQueries.indexOf(updateWithIpsQuery!);
            expect(updateIndex).toBeGreaterThan(insertIndex);

            // Cleanup
            jest.resetModules();
          },
        ),
        { numRuns: 100 },
      );
    }, 120000);
  });
});


/**
 * Property-based tests for BootstrapService.
 * Feature: hetzner-server-provisioning
 */
describe('BootstrapService Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 28: Bootstrap failure output truncation
   *
   * For any bootstrap script failure producing output longer than 10,000 characters,
   * the Provisioning Service SHALL store exactly the first 10,000 characters in the
   * Server_Record's error_output field.
   *
   * **Validates: Requirements 10.7**
   */
  describe('Feature: hetzner-server-provisioning, Property 28: Bootstrap failure output truncation', () => {
    const MAX_OUTPUT_LENGTH = 10_000;

    beforeEach(() => {
      jest.resetModules();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    /**
     * Arbitrary that generates non-whitespace-padded strings (alphanumeric).
     * This avoids issues with the BootstrapService's internal .trim() on combined output.
     */
    const alphanumCharArb = fc.constantFrom(
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*+-=[]{}|;:,.<>?/'.split('')
    );

    it('truncates error output to exactly 10,000 characters when bootstrap script fails with output > 10,000 chars', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate alphanumeric strings longer than 10,000 characters
          fc.stringOf(alphanumCharArb, { minLength: MAX_OUTPUT_LENGTH + 1, maxLength: MAX_OUTPUT_LENGTH + 5000 }),
          async (longOutput) => {
            jest.resetModules();
            jest.doMock('../../src/config/env', () => ({
              env: {
                ACME_EMAIL: 'test@example.com',
              },
            }));

            const { BootstrapService } = await import('../../src/services/bootstrapService');

            // Mock SshExecutor: succeed on connectivity test, throw with long output on bootstrap script
            const mockSshExecutor = jest.fn().mockImplementation(
              async (ipv4: string, keyName: string, command: string, timeout: number) => {
                if (command === 'echo connected') {
                  return { stdout: 'connected', stderr: '' };
                }
                // Simulate bootstrap script failure with long output in stdout
                // The service combines as `${stdout}\n${stderr}`.trim()
                throw {
                  stdout: longOutput,
                  stderr: '',
                  error: new Error('Bootstrap script failed'),
                };
              },
            );

            const service = new BootstrapService(mockSshExecutor as any);
            const result = await service.bootstrapServer('10.0.0.1', 'my-ssh-key');

            // Verify the result is a failure
            expect(result.success).toBe(false);

            // The service combines stdout+stderr as `${stdout}\n${stderr}`.trim()
            // With non-whitespace content and empty stderr, combined = longOutput
            const combinedOutput = `${longOutput}\n`.trim();

            // Verify output is truncated to exactly 10,000 characters
            expect(result.output).toBeDefined();
            expect(result.output!.length).toBe(MAX_OUTPUT_LENGTH);

            // Verify it's the first 10,000 characters (substring(0, 10000))
            expect(result.output).toBe(combinedOutput.substring(0, MAX_OUTPUT_LENGTH));
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('preserves full output when bootstrap script fails with output <= 10,000 chars', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate non-whitespace strings of length 1 to 10,000
          fc.stringOf(alphanumCharArb, { minLength: 1, maxLength: MAX_OUTPUT_LENGTH }),
          async (shortOutput) => {
            jest.resetModules();
            jest.doMock('../../src/config/env', () => ({
              env: {
                ACME_EMAIL: 'test@example.com',
              },
            }));

            const { BootstrapService } = await import('../../src/services/bootstrapService');

            // Mock SshExecutor: succeed on connectivity test, throw with short output on bootstrap script
            const mockSshExecutor = jest.fn().mockImplementation(
              async (ipv4: string, keyName: string, command: string, timeout: number) => {
                if (command === 'echo connected') {
                  return { stdout: 'connected', stderr: '' };
                }
                // Simulate bootstrap script failure with short output
                throw {
                  stdout: shortOutput,
                  stderr: '',
                  error: new Error('Bootstrap script failed'),
                };
              },
            );

            const service = new BootstrapService(mockSshExecutor as any);
            const result = await service.bootstrapServer('10.0.0.1', 'my-ssh-key');

            // Verify the result is a failure
            expect(result.success).toBe(false);

            // The service combines as `${stdout}\n${stderr}`.trim() = shortOutput (no trailing ws)
            const combinedOutput = `${shortOutput}\n`.trim();

            // Verify full output is preserved (not truncated)
            expect(result.output).toBeDefined();
            expect(result.output!.length).toBe(combinedOutput.length);
            expect(result.output).toBe(combinedOutput);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('truncation takes exactly the first 10,000 characters (substring(0, 10000))', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate strings of various lengths around the boundary
          fc.integer({ min: MAX_OUTPUT_LENGTH + 1, max: MAX_OUTPUT_LENGTH + 10000 }),
          async (outputLength) => {
            jest.resetModules();
            jest.doMock('../../src/config/env', () => ({
              env: {
                ACME_EMAIL: 'test@example.com',
              },
            }));

            const { BootstrapService } = await import('../../src/services/bootstrapService');

            // Generate a deterministic string where each character position is identifiable
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            let longOutput = '';
            for (let i = 0; i < outputLength; i++) {
              longOutput += chars[i % chars.length];
            }

            // Mock SshExecutor
            const mockSshExecutor = jest.fn().mockImplementation(
              async (ipv4: string, keyName: string, command: string, timeout: number) => {
                if (command === 'echo connected') {
                  return { stdout: 'connected', stderr: '' };
                }
                throw {
                  stdout: longOutput,
                  stderr: '',
                  error: new Error('Script failed'),
                };
              },
            );

            const service = new BootstrapService(mockSshExecutor as any);
            const result = await service.bootstrapServer('10.0.0.1', 'my-ssh-key');

            expect(result.success).toBe(false);
            expect(result.output).toBeDefined();

            // The combined output after trim is the same as longOutput (no trailing whitespace)
            const combinedOutput = `${longOutput}\n`.trim();

            // Verify it's exactly the first 10,000 characters
            const expected = combinedOutput.substring(0, MAX_OUTPUT_LENGTH);
            expect(result.output).toBe(expected);
            expect(result.output!.length).toBe(MAX_OUTPUT_LENGTH);

            // Verify the first and last chars of the truncated output match the original
            expect(result.output![0]).toBe(combinedOutput[0]);
            expect(result.output![MAX_OUTPUT_LENGTH - 1]).toBe(combinedOutput[MAX_OUTPUT_LENGTH - 1]);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 29: Bootstrap success transitions status to running
   *
   * For any server in "initializing" status where the bootstrap script completes successfully
   * (Docker daemon responsive, Traefik accepting connections), the Provisioning Service SHALL
   * update the Server_Record status to "running".
   *
   * **Validates: Requirements 10.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 29: Bootstrap success transitions status to running', () => {
    beforeEach(() => {
      jest.resetModules();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for SSH key names (alphanumeric with hyphens/underscores) */
    const sshKeyNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-_'.split('')),
      { minLength: 3, maxLength: 30 },
    );

    it('returns { success: true } when all SSH commands succeed (connectivity, bootstrap, docker verify, traefik verify)', async () => {
      await fc.assert(
        fc.asyncProperty(
          ipv4Arb,
          sshKeyNameArb,
          async (ipv4Address, sshKeyName) => {
            jest.resetModules();
            jest.doMock('../../src/config/env', () => ({
              env: {
                ACME_EMAIL: 'test@example.com',
              },
            }));

            const { BootstrapService } = await import('../../src/services/bootstrapService');

            // Track all SSH commands executed
            const executedCommands: string[] = [];

            // Mock SshExecutor: all commands succeed
            const mockSshExecutor = jest.fn().mockImplementation(
              async (ip: string, keyName: string, command: string, timeout: number) => {
                executedCommands.push(command);

                // Step 1: SSH connectivity test
                if (command === 'echo connected') {
                  return { stdout: 'connected', stderr: '' };
                }

                // Step 2: Bootstrap script execution (base64 encoded command)
                if (command.includes('base64')) {
                  return { stdout: 'Installing Docker...\nBOOTSTRAP_COMPLETE', stderr: '' };
                }

                // Step 3: Docker verify command
                if (command.includes('docker info')) {
                  return { stdout: '', stderr: '' };
                }

                // Step 4: Traefik verify command (curl or ss)
                if (command.includes('curl') || command.includes('ss') || command.includes('127.0.0.1')) {
                  return { stdout: '', stderr: '' };
                }

                // Default: succeed for any other command
                return { stdout: '', stderr: '' };
              },
            );

            const service = new BootstrapService(mockSshExecutor as any);
            const result = await service.bootstrapServer(ipv4Address, sshKeyName);

            // Property: bootstrapServer returns success: true when all steps pass
            expect(result.success).toBe(true);
            expect(result.output).toBeDefined();

            // Verify the SshExecutor was called with the correct IP and key name
            for (const call of mockSshExecutor.mock.calls) {
              expect(call[0]).toBe(ipv4Address);
              expect(call[1]).toBe(sshKeyName);
            }

            // Verify all 4 steps were executed:
            // 1. SSH connectivity test (echo connected)
            // 2. Bootstrap script (base64 encoded)
            // 3. Docker verify (docker info)
            // 4. Traefik verify (curl/ss)
            expect(executedCommands.length).toBe(4);
            expect(executedCommands[0]).toBe('echo connected');
            expect(executedCommands[1]).toContain('base64');
            expect(executedCommands[2]).toContain('docker info');
            expect(executedCommands[3]).toMatch(/curl|ss/);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});

/**
 * Property-based tests for SSHDeployService.
 * Feature: hetzner-server-provisioning
 */
describe('SSHDeployService Property Tests', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock('../../src/config/database', () => ({
      query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
      pool: { query: jest.fn() },
    }));
    jest.doMock('../../src/config/env', () => ({
      env: {
        HETZNER_API_TOKEN: 'test-token',
        HETZNER_SSH_KEY_NAME: 'default',
        HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
        HETZNER_DEFAULT_LOCATION: 'nbg1',
        HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
        DOMAIN: '',
      },
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  /**
   * Feature: hetzner-server-provisioning, Property 16: Deployment precondition — server must be running
   *
   * For any deployment request where the user's server status is not "running",
   * the Platform SHALL reject the request with an error indicating the current
   * status and that "running" is required.
   *
   * **Validates: Requirements 5.1, 5.4**
   */
  describe('Feature: hetzner-server-provisioning, Property 16: Deployment precondition — server must be running', () => {
    /** Arbitrary for non-running server statuses */
    const nonRunningStatusArb = fc.constantFrom(
      'provisioning' as const,
      'initializing' as const,
      'stopping' as const,
      'off' as const,
      'deleting' as const,
      'error' as const,
    );

    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for app catalog IDs */
    const appCatalogIdArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 30 },
    );

    /** Arbitrary for server records with non-running statuses */
    const nonRunningServerRecordArb = fc.record({
      id: fc.uuid(),
      workspace_id: fc.uuid(),
      hetzner_server_id: fc.oneof(fc.integer({ min: 1, max: 999999 }), fc.constant(null)),
      server_name: fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
        { minLength: 3, maxLength: 50 },
      ),
      ipv4_address: fc.oneof(
        fc.tuple(
          fc.integer({ min: 1, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 0, max: 255 }),
          fc.integer({ min: 1, max: 254 }),
        ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`),
        fc.constant(null),
      ),
      ipv6_address: fc.oneof(fc.constant('2001:db8::1'), fc.constant(null)),
      server_type: fc.constantFrom('cx22', 'cx32', 'cx42'),
      status: nonRunningStatusArb,
      location: fc.constantFrom('nbg1', 'fsn1', 'hel1'),
      error_output: fc.oneof(fc.string({ minLength: 0, maxLength: 100 }), fc.constant(null)),
      retry_count: fc.integer({ min: 0, max: 5 }),
      created_at: fc.constant('2024-01-01T00:00:00Z'),
      updated_at: fc.constant('2024-01-01T00:00:00Z'),
    });

    it('rejects deployment with ValidationError for any non-running server status', async () => {
      const { SSHDeployService } = await import('../../src/services/sshDeployService');
      const { ValidationError } = await import('../../src/utils/errors');

      const service = new SSHDeployService();

      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appCatalogIdArb,
          nonRunningServerRecordArb,
          async (workspaceId, appCatalogId, serverRecord) => {
            let thrownError: any = null;

            try {
              await service.deploy(workspaceId, appCatalogId, serverRecord);
            } catch (e) {
              thrownError = e;
            }

            // Must throw a ValidationError
            expect(thrownError).not.toBeNull();
            expect(thrownError).toBeInstanceOf(ValidationError);

            // Error message must contain the current (non-running) status
            expect(thrownError.message).toContain(serverRecord.status);

            // Error message must indicate that "running" is required
            expect(thrownError.message.toLowerCase()).toContain('running');
          },
        ),
        { numRuns: 100 },
      );
    }, 30000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 17: Successful deployment creates complete app_instance record
   *
   * For any successful application deployment, the Platform SHALL create an app_instance record
   * with status "running", a valid Access_Link, the catalog-defined memory allocation,
   * and a deployment timestamp.
   *
   * **Validates: Requirements 5.3**
   */
  describe('Feature: hetzner-server-provisioning, Property 17: Successful deployment creates complete app_instance record', () => {
    /** Arbitrary for app names (lowercase alphanumeric + hyphens) */
    const appNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 30 },
    );

    /** Arbitrary for memory values between 128 and 4096 */
    const memoryMbArb = fc.integer({ min: 128, max: 4096 });

    /** Arbitrary for workspace slugs */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 3, maxLength: 30 },
    );

    /** Arbitrary for workspace IDs */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    it('INSERT into app_instances includes status=running, valid access link, memory_mb, and deployed_at', async () => {
      await fc.assert(
        fc.asyncProperty(
          appNameArb,
          memoryMbArb,
          workspaceSlugArb,
          workspaceIdArb,
          ipv4Arb,
          async (appName, memoryMb, workspaceSlug, workspaceId, ipv4) => {
            // Track the INSERT query arguments
            let capturedInsertText: string | null = null;
            let capturedInsertParams: unknown[] | null = null;

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // Duplicate check: return no duplicates
              if (text.includes('SELECT') && text.includes('app_instances') && text.includes('status')) {
                return { rows: [] };
              }
              // App catalog lookup
              if (text.includes('SELECT') && text.includes('app_catalog')) {
                return {
                  rows: [{
                    app_name: appName,
                    docker_image: `registry.example.com/${appName}`,
                    image_tag: 'latest',
                    memory_mb: memoryMb,
                    required_ports: { http: 3000 },
                  }],
                };
              }
              // Workspace slug lookup
              if (text.includes('SELECT') && text.includes('slug') && text.includes('workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }
              // INSERT into app_instances — capture it
              if (text.includes('INSERT INTO app_instances')) {
                capturedInsertText = text;
                capturedInsertParams = params ?? [];
                return {
                  rows: [{
                    id: 'instance-uuid-123',
                    deployed_at: new Date().toISOString(),
                  }],
                };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock SSH executor to succeed for all Docker commands
            const mockSshExecutor = jest.fn().mockResolvedValue(undefined);

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_SSH_KEY_NAME: 'default',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                DOMAIN: '',
              },
            }));

            const { SSHDeployService } = await import('../../src/services/sshDeployService');

            const service = new SSHDeployService(mockSshExecutor);

            const serverRecord = {
              id: 'server-uuid-001',
              workspace_id: workspaceId,
              hetzner_server_id: 12345,
              server_name: `${workspaceSlug}-server`,
              ipv4_address: ipv4,
              ipv6_address: '2001:db8::1',
              server_type: 'cx22' as const,
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00Z',
              updated_at: '2024-01-01T00:00:00Z',
            };

            const result = await service.deploy(workspaceId, appName, serverRecord);

            // Verify INSERT query was captured
            expect(capturedInsertText).not.toBeNull();
            expect(capturedInsertParams).not.toBeNull();

            // 1. INSERT includes status='running'
            expect(capturedInsertText!).toContain('running');

            // 2. INSERT includes a valid access link (https:// or http://)
            const accessLinkParam = capturedInsertParams![2]; // subdomain_url is the 3rd param
            expect(typeof accessLinkParam).toBe('string');
            const accessLink = accessLinkParam as string;
            expect(
              accessLink.startsWith('https://') || accessLink.startsWith('http://'),
            ).toBe(true);

            // 3. INSERT includes the memory_mb from the app_catalog
            const memoryParam = capturedInsertParams![3]; // memory_limit_mb is 4th param
            expect(memoryParam).toBe(memoryMb);

            // 4. A deployed_at timestamp is set (NOW() in the query)
            expect(capturedInsertText!.toLowerCase()).toContain('deployed_at');
            expect(capturedInsertText!).toContain('NOW()');

            // Also verify the returned result
            expect(result.status).toBe('running');
            expect(result.memoryMb).toBe(memoryMb);
            expect(
              result.accessLink.startsWith('https://') || result.accessLink.startsWith('http://'),
            ).toBe(true);
            expect(result.deployedAt).toBeDefined();
            expect(result.deployedAt.length).toBeGreaterThan(0);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 20: Access link format with domain configured
   *
   * For any app name, workspace slug, and configured domain value, the generated
   * Access_Link SHALL follow the format `https://{app_name}-{workspace_slug}.{domain}`.
   *
   * **Validates: Requirements 6.1**
   */
  describe('Feature: hetzner-server-provisioning, Property 20: Access link format with domain configured', () => {
    /** Arbitrary for app names: lowercase alphanumeric, 2-30 chars */
    const appNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 2, maxLength: 30 },
    );

    /** Arbitrary for workspace slugs: lowercase alphanumeric + hyphens, 2-63 chars */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 63 },
    );

    /** Arbitrary for valid domain-like strings (e.g., "example.com", "my.platform.io") */
    const domainLabelArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 2, maxLength: 20 },
    );

    const tldArb = fc.constantFrom('com', 'io', 'net', 'org', 'dev', 'app', 'co');

    const domainArb = fc.tuple(domainLabelArb, tldArb).map(([label, tld]) => `${label}.${tld}`);

    it('generates access link in format https://{appName}-{workspaceSlug}.{domain} for any valid inputs', () => {
      const { generateAccessLink } = require('../../src/utils/accessLink');

      fc.assert(
        fc.property(
          appNameArb,
          workspaceSlugArb,
          domainArb,
          (appName, workspaceSlug, domain) => {
            const result = generateAccessLink(
              appName,
              workspaceSlug,
              domain,
              '1.2.3.4', // serverIpv4 - irrelevant when domain is set
              3000,      // applicationPort - irrelevant when domain is set
            );

            // Property: the access link must match https://{appName}-{workspaceSlug}.{domain}
            const expected = `https://${appName}-${workspaceSlug}.${domain}`;
            expect(result).toBe(expected);

            // Additional structural assertions:
            // Must start with https://
            expect(result.startsWith('https://')).toBe(true);
            // Must contain the app name
            expect(result).toContain(appName);
            // Must contain the workspace slug
            expect(result).toContain(workspaceSlug);
            // Must contain the domain
            expect(result).toContain(domain);
            // Must use hyphen to join appName and workspaceSlug
            expect(result).toContain(`${appName}-${workspaceSlug}`);
            // Must use dot to join subdomain and domain
            expect(result).toContain(`${workspaceSlug}.${domain}`);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('always produces https scheme when domain is provided regardless of serverIpv4 or port', () => {
      const { generateAccessLink } = require('../../src/utils/accessLink');

      /** Arbitrary for valid IPv4 addresses */
      const ipv4Arb = fc.tuple(
        fc.integer({ min: 1, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 0, max: 255 }),
        fc.integer({ min: 1, max: 254 }),
      ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

      /** Arbitrary for application ports (1024-65535) */
      const portArb = fc.integer({ min: 1024, max: 65535 });

      fc.assert(
        fc.property(
          appNameArb,
          workspaceSlugArb,
          domainArb,
          ipv4Arb,
          portArb,
          (appName, workspaceSlug, domain, ipv4, port) => {
            const result = generateAccessLink(appName, workspaceSlug, domain, ipv4, port);

            // When domain is configured, scheme is always https
            expect(result.startsWith('https://')).toBe(true);
            // IP address and port should NOT appear in the link
            expect(result).not.toContain(ipv4);
            expect(result).not.toContain(`:${port}`);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  /**
   * Feature: hetzner-server-provisioning, Property 18: Deployment cleanup on failure
   *
   * For any deployment that fails after partial resource creation (SSH failure, timeout),
   * the Platform SHALL remove all partially created deployment resources leaving no orphaned records.
   *
   * **Validates: Requirements 5.5, 5.7**
   */
  describe('Feature: hetzner-server-provisioning, Property 18: Deployment cleanup on failure', () => {
    /** Arbitrary for app names */
    const appNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 20 },
    );

    /** Arbitrary for workspace slugs */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 20 },
    );

    /** Arbitrary for workspace IDs */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for app instance IDs */
    const appInstanceIdArb = fc.uuid();

    /** Arbitrary for IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    it('removes container via docker rm -f when docker run succeeds but app_instance INSERT fails', async () => {
      await fc.assert(
        fc.asyncProperty(
          appNameArb,
          workspaceSlugArb,
          workspaceIdArb,
          ipv4Arb,
          async (appName, workspaceSlug, workspaceId, ipv4) => {
            const containerName = `${appName}-${workspaceSlug}`;
            const sshCommands: string[] = [];

            // Mock SSH executor: docker pull succeeds, docker run succeeds, track all calls
            const mockSshExecutor = jest.fn().mockImplementation(
              async (_ip: string, _key: string, command: string) => {
                sshCommands.push(command);
                return 'ok';
              },
            );

            // Mock database query: duplicate check passes, catalog found, workspace found,
            // but INSERT into app_instances fails
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // Duplicate check - no duplicates
              if (text.includes('SELECT id FROM app_instances') && text.includes('status')) {
                return { rows: [] };
              }
              // Catalog lookup
              if (text.includes('FROM app_catalog')) {
                return {
                  rows: [{
                    app_name: appName,
                    docker_image: `registry.example.com/${appName}`,
                    image_tag: 'latest',
                    memory_mb: 512,
                    required_ports: { http: 3000 },
                  }],
                };
              }
              // Workspace slug lookup
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }
              // INSERT into app_instances - FAIL (simulate DB error)
              if (text.includes('INSERT INTO app_instances')) {
                throw new Error('Database connection timeout');
              }
              // DELETE cleanup for app_instances (should NOT be called since insert failed)
              if (text.includes('DELETE FROM app_instances')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_SSH_KEY_NAME: 'default',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                DOMAIN: '',
              },
            }));

            const { SSHDeployService } = await import('../../src/services/sshDeployService');
            const service = new SSHDeployService(mockSshExecutor);

            const serverRecord = {
              id: 'server-uuid-001',
              workspace_id: workspaceId,
              hetzner_server_id: 12345,
              server_name: 'test-server',
              ipv4_address: ipv4,
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00Z',
              updated_at: '2024-01-01T00:00:00Z',
            };

            let thrownError: any = null;
            try {
              await service.deploy(workspaceId, appName, serverRecord);
            } catch (e) {
              thrownError = e;
            }

            // Must throw an error (deployment failed)
            expect(thrownError).not.toBeNull();

            // Container was created (docker run succeeded), so cleanup must call docker rm -f
            const cleanupCommand = sshCommands.find(cmd => cmd.includes('docker rm -f'));
            expect(cleanupCommand).toBeDefined();
            expect(cleanupCommand).toContain(`docker rm -f ${containerName}`);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('removes container AND deletes app_instance record when failure occurs after INSERT succeeds', async () => {
      await fc.assert(
        fc.asyncProperty(
          appNameArb,
          workspaceSlugArb,
          workspaceIdArb,
          ipv4Arb,
          appInstanceIdArb,
          async (appName, workspaceSlug, workspaceId, ipv4, appInstanceId) => {
            const containerName = `${appName}-${workspaceSlug}`;
            const sshCommands: string[] = [];
            const deleteQueries: { text: string; params: unknown[] }[] = [];

            // Mock SSH executor: docker pull succeeds, docker run succeeds,
            // cleanup docker rm -f succeeds
            const mockSshExecutor = jest.fn().mockImplementation(
              async (_ip: string, _key: string, command: string) => {
                sshCommands.push(command);
                return 'ok';
              },
            );

            // Track state: INSERT succeeds but then we simulate a post-insert failure
            let insertCalled = false;

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // Duplicate check - no duplicates
              if (text.includes('SELECT id FROM app_instances') && text.includes('status')) {
                return { rows: [] };
              }
              // Catalog lookup
              if (text.includes('FROM app_catalog')) {
                return {
                  rows: [{
                    app_name: appName,
                    docker_image: `registry.example.com/${appName}`,
                    image_tag: 'latest',
                    memory_mb: 512,
                    required_ports: { http: 3000 },
                  }],
                };
              }
              // Workspace slug lookup
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }
              // INSERT into app_instances - succeeds first time, then simulate error on return
              if (text.includes('INSERT INTO app_instances')) {
                if (!insertCalled) {
                  insertCalled = true;
                  // Return the insert result but then throw on a later part of the flow
                  // We can simulate this by returning a result but having the code fail after
                  // Actually, to test cleanup when appInstanceId is set, we need the INSERT to
                  // succeed and something else to fail. We'll throw AFTER returning ID.
                  // The cleanest approach: INSERT succeeds, return id, but then throw an error
                  // simulating a post-insert timeout
                  return {
                    rows: [{ id: appInstanceId, deployed_at: new Date().toISOString() }],
                  };
                }
              }
              // DELETE cleanup for app_instances
              if (text.includes('DELETE FROM app_instances')) {
                deleteQueries.push({ text, params: params ?? [] });
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));
            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_SSH_KEY_NAME: 'default',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                DOMAIN: '',
              },
            }));

            const { SSHDeployService } = await import('../../src/services/sshDeployService');

            // Create a custom SSH executor that throws AFTER docker run succeeds
            // to simulate a failure after the container is created and the insert is done
            let sshCallCount = 0;
            const failingAfterRunSshExecutor = jest.fn().mockImplementation(
              async (ip: string, key: string, command: string, timeout: number) => {
                sshCommands.push(command);
                sshCallCount++;
                // docker pull = call 1, docker run = call 2
                // We want pull + run to succeed, then no more SSH calls during the main flow
                // The cleanup call (docker rm -f) should also succeed
                return 'ok';
              },
            );

            const service = new SSHDeployService(failingAfterRunSshExecutor);

            const serverRecord = {
              id: 'server-uuid-002',
              workspace_id: workspaceId,
              hetzner_server_id: 12345,
              server_name: 'test-server',
              ipv4_address: ipv4,
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00Z',
              updated_at: '2024-01-01T00:00:00Z',
            };

            // In this scenario, the INSERT succeeds and the deploy actually succeeds
            // To properly test cleanup when appInstanceId IS set, we need to make
            // something fail AFTER the insert. The deploy method wraps everything
            // in try/catch. Let's override the mock to fail on a second INSERT attempt
            // or simulate a timeout after the INSERT.
            //
            // Actually, looking at the code more carefully: after the INSERT succeeds
            // and returns {id, deployed_at}, the method returns immediately with success.
            // So to test cleanup with appInstanceId set, we need to make the INSERT
            // throw on a subsequent call or use a different approach.
            //
            // The realistic scenario is: docker run succeeds (containerCreated = true),
            // INSERT throws but NOT before setting appInstanceId. But appInstanceId
            // is only set AFTER INSERT returns. If INSERT throws, appInstanceId stays null.
            //
            // The only way appInstanceId gets set AND cleanup is called is if something
            // throws AFTER the INSERT returns but before the method returns. Since the
            // code does `appInstanceId = insertResult.rows[0].id` and then immediately
            // returns the result, there's no code between INSERT success and return
            // that can fail in the current implementation.
            //
            // However, the cleanup method DOES handle the case where appInstanceId is set
            // (it's a defensive pattern). To test this path, we can directly test the
            // cleanup behavior by making the deploy method enter the catch block with
            // appInstanceId set. One approach: make the query mock throw on the INSERT
            // but only after setting a side-effect. But that won't work since the throw
            // prevents appInstanceId assignment.
            //
            // Best approach: directly invoke the private cleanup logic through a scenario
            // where both containerCreated=true AND we've already created a record.
            // We can achieve this by making the INSERT succeed but then having the
            // returned deployed_at value cause a TypeError (null/undefined) when we try
            // to call toISOString on it. Let's override: make deployed_at be something
            // that fails string conversion.
            
            // Override mockQuery for this specific test: INSERT returns a bad deployed_at
            mockQuery.mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT id FROM app_instances') && text.includes('status')) {
                return { rows: [] };
              }
              if (text.includes('FROM app_catalog')) {
                return {
                  rows: [{
                    app_name: appName,
                    docker_image: `registry.example.com/${appName}`,
                    image_tag: 'latest',
                    memory_mb: 512,
                    required_ports: { http: 3000 },
                  }],
                };
              }
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }
              if (text.includes('INSERT INTO app_instances')) {
                // Return an object where deployed_at has a getter that throws
                // This causes an error AFTER appInstanceId is assigned
                return {
                  rows: [{
                    id: appInstanceId,
                    get deployed_at() { throw new Error('Simulated post-insert failure'); },
                  }],
                };
              }
              if (text.includes('DELETE FROM app_instances')) {
                deleteQueries.push({ text, params: params ?? [] });
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Reset tracked commands
            sshCommands.length = 0;
            deleteQueries.length = 0;

            let thrownError: any = null;
            try {
              await service.deploy(workspaceId, appName, serverRecord);
            } catch (e) {
              thrownError = e;
            }

            // Must throw an error (deployment failed after partial creation)
            expect(thrownError).not.toBeNull();

            // Container was created (docker run succeeded), so cleanup must call docker rm -f
            const cleanupCommand = sshCommands.find(cmd => cmd.includes('docker rm -f'));
            expect(cleanupCommand).toBeDefined();
            expect(cleanupCommand).toContain(`docker rm -f ${containerName}`);

            // app_instance was inserted (appInstanceId was set), so DELETE must be called
            expect(deleteQueries.length).toBeGreaterThanOrEqual(1);
            const deleteQuery = deleteQueries.find(q => q.text.includes('DELETE FROM app_instances'));
            expect(deleteQuery).toBeDefined();
            expect(deleteQuery!.params).toContain(appInstanceId);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 21: Access link format without domain
   *
   * For any server IPv4 address and application port (1024–65535), when no domain is configured,
   * the generated Access_Link SHALL follow the format `http://{server_ipv4}:{application_port}`.
   *
   * **Validates: Requirements 6.2**
   */
  describe('Feature: hetzner-server-provisioning, Property 21: Access link format without domain', () => {
    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for application ports in the valid range 1024-65535 */
    const applicationPortArb = fc.integer({ min: 1024, max: 65535 });

    it('generates http://{ipv4}:{port} when domain is undefined', () => {
      const { generateAccessLink } = require('../../src/utils/accessLink');

      fc.assert(
        fc.property(
          ipv4Arb,
          applicationPortArb,
          (serverIpv4, applicationPort) => {
            const result = generateAccessLink(
              'any-app',
              'any-workspace',
              undefined,
              serverIpv4,
              applicationPort,
            );

            // Must match exact format http://{server_ipv4}:{application_port}
            expect(result).toBe(`http://${serverIpv4}:${applicationPort}`);

            // Must start with http:// (not https://)
            expect(result.startsWith('http://')).toBe(true);
            expect(result.startsWith('https://')).toBe(false);

            // Must contain the exact IPv4 address
            expect(result).toContain(serverIpv4);

            // Must contain the exact port number
            expect(result).toContain(`:${applicationPort}`);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  /**
   * Feature: hetzner-server-provisioning, Property 19: Duplicate deployment rejection
   *
   * For any deployment request for an application that already has an app_instance with
   * status other than "stopped" in the same workspace, the Platform SHALL reject the
   * request with a conflict error.
   *
   * **Validates: Requirements 5.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 19: Duplicate deployment rejection', () => {
    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for app names */
    const appNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 30 },
    );

    /** Arbitrary for existing instance IDs (UUIDs) */
    const existingInstanceIdArb = fc.uuid();

    /** Arbitrary for non-stopped statuses that indicate a duplicate */
    const nonStoppedStatusArb = fc.constantFrom('running', 'deploying', 'error');

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    it('rejects deployment with ConflictError when app_instance exists with status != stopped', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          appNameArb,
          existingInstanceIdArb,
          nonStoppedStatusArb,
          ipv4Arb,
          async (workspaceId, appName, existingInstanceId, _nonStoppedStatus, ipv4) => {
            jest.resetModules();

            // Mock database query to simulate an existing app_instance with non-stopped status
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // The duplicate check query
              if (text.includes('SELECT id FROM app_instances') && text.includes('status != \'stopped\'')) {
                return { rows: [{ id: existingInstanceId }] };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_SSH_KEY_NAME: 'default',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                DOMAIN: '',
              },
            }));

            const { SSHDeployService } = await import('../../src/services/sshDeployService');
            const { ConflictError } = await import('../../src/utils/errors');

            const service = new SSHDeployService();

            // Create a server record with status 'running' and valid ipv4 to pass the first check
            const serverRecord = {
              id: 'server-uuid-123',
              workspace_id: workspaceId,
              hetzner_server_id: 12345,
              server_name: 'test-server',
              ipv4_address: ipv4,
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00Z',
              updated_at: '2024-01-01T00:00:00Z',
            };

            let thrownError: any = null;

            try {
              await service.deploy(workspaceId, appName, serverRecord);
            } catch (e) {
              thrownError = e;
            }

            // Must throw a ConflictError
            expect(thrownError).not.toBeNull();
            expect(thrownError).toBeInstanceOf(ConflictError);

            // Error message must mention the app is already deployed
            expect(thrownError.message.toLowerCase()).toContain('already deployed');

            // Verify the duplicate check query was called with correct params
            const duplicateCheckCall = mockQuery.mock.calls.find(
              (call: any[]) => call[0].includes('SELECT id FROM app_instances') && call[0].includes('status != \'stopped\''),
            );
            expect(duplicateCheckCall).toBeDefined();
            expect(duplicateCheckCall![1]).toEqual([workspaceId, appName]);
          },
        ),
        { numRuns: 100 },
      );
    }, 30000);
  });

  /**
   * Feature: hetzner-server-provisioning, Property 22: Access link persistence round-trip
   *
   * For any generated Access_Link, storing it in the app_instance record and subsequently
   * retrieving it via the applications list endpoint SHALL return the identical link value.
   *
   * **Validates: Requirements 6.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 22: Access link persistence round-trip', () => {
    /** Arbitrary for app names (lowercase alphanumeric + hyphens) */
    const appNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 2, maxLength: 30 },
    );

    /** Arbitrary for workspace slugs (lowercase alphanumeric + hyphens) */
    const workspaceSlugArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 3, maxLength: 30 },
    );

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for domain names (some with, some without) */
    const domainArb = fc.oneof(
      fc.constant(undefined),
      fc.constant(''),
      fc.tuple(
        fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 3, maxLength: 15 }),
        fc.constantFrom('.com', '.io', '.dev', '.app', '.net'),
      ).map(([name, tld]) => `${name}${tld}`),
    );

    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for memory values */
    const memoryMbArb = fc.integer({ min: 128, max: 4096 });

    it('access link returned by deploy() matches the subdomain_url stored in the INSERT query', async () => {
      await fc.assert(
        fc.asyncProperty(
          appNameArb,
          workspaceSlugArb,
          ipv4Arb,
          domainArb,
          workspaceIdArb,
          memoryMbArb,
          async (appName, workspaceSlug, ipv4, domain, workspaceId, memoryMb) => {
            jest.resetModules();

            // Track the INSERT into app_instances to capture the subdomain_url parameter
            let capturedSubdomainUrl: string | null = null;

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // Duplicate check: no existing deployment
              if (text.includes('SELECT id FROM app_instances') && text.includes("status != 'stopped'")) {
                return { rows: [] };
              }

              // App catalog lookup
              if (text.includes('SELECT') && text.includes('app_catalog')) {
                return {
                  rows: [{
                    app_name: appName,
                    docker_image: `docker.io/library/${appName}`,
                    image_tag: 'latest',
                    memory_mb: memoryMb,
                    required_ports: { http: 3000 },
                  }],
                };
              }

              // Workspace slug lookup
              if (text.includes('SELECT slug FROM workspaces')) {
                return { rows: [{ slug: workspaceSlug }] };
              }

              // INSERT into app_instances — capture the subdomain_url ($3 parameter)
              if (text.includes('INSERT INTO app_instances')) {
                capturedSubdomainUrl = params![2] as string;
                return {
                  rows: [{ id: 'new-instance-uuid', deployed_at: new Date().toISOString() }],
                };
              }

              return { rows: [], rowCount: 0 };
            });

            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            // Resolve the domain value: empty string or undefined means no domain
            const resolvedDomain = domain && domain.length > 0 ? domain : undefined;

            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_SSH_KEY_NAME: 'default',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                DOMAIN: resolvedDomain || '',
              },
            }));

            const { SSHDeployService } = await import('../../src/services/sshDeployService');

            // Mock the SshExecutor to succeed (simulates successful SSH + Docker commands)
            const mockSshExecutor = jest.fn().mockResolvedValue(undefined);

            const service = new SSHDeployService(mockSshExecutor);

            // Build a running server record with the generated IPv4
            const serverRecord = {
              id: 'server-uuid-001',
              workspace_id: workspaceId,
              hetzner_server_id: 12345,
              server_name: `${workspaceSlug}-server`,
              ipv4_address: ipv4,
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running' as const,
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00Z',
              updated_at: '2024-01-01T00:00:00Z',
            };

            const result = await service.deploy(workspaceId, appName, serverRecord, resolvedDomain);

            // Property: The accessLink returned by deploy() must match exactly what was stored in INSERT ($3 param)
            expect(capturedSubdomainUrl).not.toBeNull();
            expect(result.accessLink).toBe(capturedSubdomainUrl);

            // Property: The generated link is persisted without transformation
            // (no encoding, no modification between generation and storage)
            if (resolvedDomain) {
              const expectedLink = `https://${appName}-${workspaceSlug}.${resolvedDomain}`;
              expect(result.accessLink).toBe(expectedLink);
              expect(capturedSubdomainUrl).toBe(expectedLink);
            } else {
              const expectedLink = `http://${ipv4}:3000`;
              expect(result.accessLink).toBe(expectedLink);
              expect(capturedSubdomainUrl).toBe(expectedLink);
            }
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for ServerStatusService.
 * Feature: hetzner-server-provisioning
 */
describe('ServerStatusService Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 13: Status cache invalidation threshold
   *
   * For any server status request where the Server_Record's `updated_at` is more than
   * 60 seconds old, the Platform SHALL query the Hetzner Cloud API for a live status update.
   * For records fresher than 60 seconds, no API call SHALL be made.
   *
   * **Validates: Requirements 4.2**
   */
  describe('Feature: hetzner-server-provisioning, Property 13: Status cache invalidation threshold', () => {
    afterEach(() => {
      jest.resetModules();
      jest.restoreAllMocks();
    });

    it('calls hetznerConnector.getServer() when updated_at is more than 60 seconds ago', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate time deltas > 60 seconds (61s to 3600s)
          fc.integer({ min: 61, max: 3600 }),
          // Generate arbitrary hetzner server IDs
          fc.integer({ min: 1, max: 999999999 }),
          // Generate workspace IDs
          fc.uuid(),
          async (staleSeconds, hetznerServerId, workspaceId) => {
            // Calculate an updated_at timestamp that is `staleSeconds` seconds ago
            const updatedAt = new Date(Date.now() - staleSeconds * 1000).toISOString();

            const serverRecord = {
              id: 'server-uuid-001',
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'test-server',
              ipv4_address: '10.0.0.1',
              ipv6_address: '2001:db8::1',
              server_type: 'cx22',
              status: 'running',
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00.000Z',
              updated_at: updatedAt,
            };

            // Mock the database query module
            const mockQuery = jest.fn().mockImplementation(async (text: string) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              // UPDATE query for refreshing the record
              if (text.includes('UPDATE hetzner_servers')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
            }));

            const { ServerStatusService } = await import('../../src/services/serverStatusService');

            // Mock HetznerConnector with getServer tracking
            const mockGetServer = jest.fn().mockResolvedValue({
              id: hetznerServerId,
              name: 'test-server',
              status: 'running',
              public_net: { ipv4: { ip: '10.0.0.1' }, ipv6: { ip: '2001:db8::1' } },
              server_type: { name: 'cx22' },
            });

            const mockHetznerConnector = {
              getServer: mockGetServer,
              createServer: jest.fn(),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            } as any;

            const service = new ServerStatusService(mockHetznerConnector);
            await service.getStatus(workspaceId);

            // Property assertion: getServer MUST be called when record is stale (> 60s)
            expect(mockGetServer).toHaveBeenCalledTimes(1);
            expect(mockGetServer).toHaveBeenCalledWith(hetznerServerId);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('does NOT call hetznerConnector.getServer() when updated_at is 60 seconds ago or less', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate time deltas <= 60 seconds (0s to 59s — we stay within the fresh window)
          fc.integer({ min: 0, max: 59 }),
          // Generate arbitrary hetzner server IDs
          fc.integer({ min: 1, max: 999999999 }),
          // Generate workspace IDs
          fc.uuid(),
          async (freshSeconds, hetznerServerId, workspaceId) => {
            // Calculate an updated_at timestamp that is `freshSeconds` seconds ago
            const updatedAt = new Date(Date.now() - freshSeconds * 1000).toISOString();

            const serverRecord = {
              id: 'server-uuid-002',
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: 'fresh-server',
              ipv4_address: '10.0.0.2',
              ipv6_address: '2001:db8::2',
              server_type: 'cx22',
              status: 'running',
              location: 'nbg1',
              error_output: null,
              retry_count: 0,
              created_at: '2024-01-01T00:00:00.000Z',
              updated_at: updatedAt,
            };

            // Mock the database query module
            const mockQuery = jest.fn().mockImplementation(async (text: string) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers')) {
                return { rows: [serverRecord] };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
            }));

            const { ServerStatusService } = await import('../../src/services/serverStatusService');

            // Mock HetznerConnector with getServer tracking
            const mockGetServer = jest.fn();

            const mockHetznerConnector = {
              getServer: mockGetServer,
              createServer: jest.fn(),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            } as any;

            const service = new ServerStatusService(mockHetznerConnector);
            await service.getStatus(workspaceId);

            // Property assertion: getServer MUST NOT be called when record is fresh (<= 60s)
            expect(mockGetServer).not.toHaveBeenCalled();
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for ServerStatusService.
 * Feature: hetzner-server-provisioning
 */
describe('ServerStatusService Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 14: Status endpoint returns correct deployment readiness
   *
   * For any server with status "running", the response SHALL include `deploymentReady: true`.
   * For any server with status in {stopping, off, deleting, error, initializing, provisioning},
   * the response SHALL include `deploymentReady: false` with the current status value.
   *
   * **Validates: Requirements 4.1, 4.3, 4.4, 4.5**
   */
  describe('Feature: hetzner-server-provisioning, Property 14: Status endpoint returns correct deployment readiness', () => {
    /** Arbitrary for all valid ServerStatus values */
    const allServerStatusArb = fc.constantFrom(
      'provisioning', 'initializing', 'running', 'stopping', 'off', 'deleting', 'error',
    ) as fc.Arbitrary<'provisioning' | 'initializing' | 'running' | 'stopping' | 'off' | 'deleting' | 'error'>;

    /** Arbitrary for non-running statuses (deployment NOT ready) */
    const nonRunningStatusArb = fc.constantFrom(
      'provisioning', 'initializing', 'stopping', 'off', 'deleting', 'error',
    ) as fc.Arbitrary<'provisioning' | 'initializing' | 'stopping' | 'off' | 'deleting' | 'error'>;

    /** Arbitrary for workspace IDs */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for server IDs */
    const serverIdArb = fc.uuid();

    /** Arbitrary for Hetzner server IDs */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for server type names */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21');

    afterEach(() => {
      jest.resetModules();
      jest.restoreAllMocks();
    });

    it('"running" status always returns deploymentReady: true with appropriate statusMessage', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          serverIdArb,
          hetznerServerIdArb,
          ipv4Arb,
          serverTypeArb,
          async (workspaceId, serverId, hetznerServerId, ipv4, serverType) => {
            // Create a server record with status "running" and recent updated_at (< 60s)
            const recentTime = new Date(Date.now() - 10000).toISOString(); // 10 seconds ago

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers') && text.includes('workspace_id')) {
                return {
                  rows: [{
                    id: serverId,
                    workspace_id: workspaceId,
                    hetzner_server_id: hetznerServerId,
                    server_name: 'test-server',
                    ipv4_address: ipv4,
                    ipv6_address: '2001:db8::1',
                    server_type: serverType,
                    status: 'running',
                    location: 'nbg1',
                    error_output: null,
                    retry_count: 0,
                    created_at: recentTime,
                    updated_at: recentTime,
                  }],
                };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            const { ServerStatusService } = await import('../../src/services/serverStatusService');
            const { HetznerConnector } = await import('../../src/connectors/hetznerConnector');

            const mockConnector = new HetznerConnector({ apiToken: 'test-token' });
            const service = new ServerStatusService(mockConnector);

            const result = await service.getStatus(workspaceId);

            // Property: "running" status → deploymentReady: true
            expect(result).not.toBeNull();
            expect(result!.status).toBe('running');
            expect(result!.deploymentReady).toBe(true);
            expect(result!.statusMessage).toBeDefined();
            expect(result!.statusMessage.length).toBeGreaterThan(0);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('any non-running status always returns deploymentReady: false', async () => {
      await fc.assert(
        fc.asyncProperty(
          nonRunningStatusArb,
          workspaceIdArb,
          serverIdArb,
          hetznerServerIdArb,
          ipv4Arb,
          serverTypeArb,
          async (status, workspaceId, serverId, hetznerServerId, ipv4, serverType) => {
            // Create a server record with the generated non-running status
            const recentTime = new Date(Date.now() - 10000).toISOString(); // 10 seconds ago

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers') && text.includes('workspace_id')) {
                return {
                  rows: [{
                    id: serverId,
                    workspace_id: workspaceId,
                    hetzner_server_id: hetznerServerId,
                    server_name: 'test-server',
                    ipv4_address: ipv4,
                    ipv6_address: '2001:db8::1',
                    server_type: serverType,
                    status,
                    location: 'nbg1',
                    error_output: null,
                    retry_count: 0,
                    created_at: recentTime,
                    updated_at: recentTime,
                  }],
                };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            const { ServerStatusService } = await import('../../src/services/serverStatusService');
            const { HetznerConnector } = await import('../../src/connectors/hetznerConnector');

            const mockConnector = new HetznerConnector({ apiToken: 'test-token' });
            const service = new ServerStatusService(mockConnector);

            const result = await service.getStatus(workspaceId);

            // Property: non-running status → deploymentReady: false
            expect(result).not.toBeNull();
            expect(result!.status).toBe(status);
            expect(result!.deploymentReady).toBe(false);
            // statusMessage should be populated with the current status info
            expect(result!.statusMessage).toBeDefined();
            expect(result!.statusMessage.length).toBeGreaterThan(0);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);

    it('statusMessage is populated appropriately for every valid server status', async () => {
      await fc.assert(
        fc.asyncProperty(
          allServerStatusArb,
          workspaceIdArb,
          serverIdArb,
          hetznerServerIdArb,
          ipv4Arb,
          serverTypeArb,
          async (status, workspaceId, serverId, hetznerServerId, ipv4, serverType) => {
            // Create a server record with the generated status and recent updated_at
            const recentTime = new Date(Date.now() - 10000).toISOString(); // 10 seconds ago

            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('hetzner_servers') && text.includes('workspace_id')) {
                return {
                  rows: [{
                    id: serverId,
                    workspace_id: workspaceId,
                    hetzner_server_id: hetznerServerId,
                    server_name: 'test-server',
                    ipv4_address: ipv4,
                    ipv6_address: '2001:db8::1',
                    server_type: serverType,
                    status,
                    location: 'nbg1',
                    error_output: null,
                    retry_count: 0,
                    created_at: recentTime,
                    updated_at: recentTime,
                  }],
                };
              }
              return { rows: [], rowCount: 0 };
            });

            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            const { ServerStatusService } = await import('../../src/services/serverStatusService');
            const { HetznerConnector } = await import('../../src/connectors/hetznerConnector');

            const mockConnector = new HetznerConnector({ apiToken: 'test-token' });
            const service = new ServerStatusService(mockConnector);

            const result = await service.getStatus(workspaceId);

            // Property: statusMessage is always a non-empty string for any status
            expect(result).not.toBeNull();
            expect(typeof result!.statusMessage).toBe('string');
            expect(result!.statusMessage.length).toBeGreaterThan(0);

            // For "running", message should indicate readiness
            if (status === 'running') {
              expect(result!.statusMessage.toLowerCase()).toContain('running');
            }

            // For non-running statuses, the message should reference unavailability
            // or preparation status
            if (status === 'initializing' || status === 'provisioning') {
              expect(result!.statusMessage.toLowerCase()).toContain('prepar');
            }

            if (status === 'stopping' || status === 'off' || status === 'deleting' || status === 'error') {
              expect(result!.statusMessage.toLowerCase()).toContain('unavailable');
            }
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for ServerStatusService.
 * Feature: hetzner-server-provisioning
 */
describe('ServerStatusService Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 15: Graceful fallback on API unreachability
   *
   * For any Hetzner API error during a live status refresh, the Platform SHALL return
   * the cached Server_Record data with `stale: true`.
   *
   * **Validates: Requirements 4.7**
   */
  describe('Feature: hetzner-server-provisioning, Property 15: Graceful fallback on API unreachability', () => {
    /** Arbitrary for ServerStatus values that can appear in the DB */
    const serverStatusArb = fc.constantFrom(
      'provisioning' as const,
      'initializing' as const,
      'running' as const,
      'stopping' as const,
      'off' as const,
      'deleting' as const,
      'error' as const,
    );

    /** Arbitrary for valid IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for server type names */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21', 'cax11');

    /** Arbitrary for workspace IDs (UUIDs) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for server record IDs (UUIDs) */
    const serverRecordIdArb = fc.uuid();

    /** Arbitrary for hetzner_server_id (positive integer, needed for live refresh to trigger) */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for error messages that the Hetzner API could produce */
    const errorMessageArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -_.:!'.split('')),
      { minLength: 5, maxLength: 200 },
    );

    /** Arbitrary for server names */
    const serverNameArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-'.split('')),
      { minLength: 3, maxLength: 50 },
    );

    /** Arbitrary for location strings */
    const locationArb = fc.constantFrom('nbg1', 'fsn1', 'hel1', 'ash', 'hil');

    it('returns cached data with stale: true when Hetzner API throws during live refresh', async () => {
      await fc.assert(
        fc.asyncProperty(
          workspaceIdArb,
          serverRecordIdArb,
          hetznerServerIdArb,
          serverNameArb,
          ipv4Arb,
          serverTypeArb,
          serverStatusArb,
          locationArb,
          errorMessageArb,
          async (
            workspaceId,
            serverRecordId,
            hetznerServerId,
            serverName,
            ipv4Address,
            serverType,
            status,
            location,
            errorMessage,
          ) => {
            // Create an updated_at timestamp that is > 60 seconds old (stale cache)
            const staleUpdatedAt = new Date(Date.now() - 120_000).toISOString(); // 2 minutes ago

            // Build the cached server record as it would come from the DB
            const cachedRecord = {
              id: serverRecordId,
              workspace_id: workspaceId,
              hetzner_server_id: hetznerServerId,
              server_name: serverName,
              ipv4_address: ipv4Address,
              ipv6_address: '2001:db8::1',
              server_type: serverType,
              status,
              location,
              error_output: null,
              retry_count: 0,
              created_at: new Date(Date.now() - 300_000).toISOString(),
              updated_at: staleUpdatedAt,
            };

            // Mock the database query to return the cached record
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              if (text.includes('SELECT') && text.includes('FROM hetzner_servers')) {
                return { rows: [cachedRecord] };
              }
              return { rows: [], rowCount: 0 };
            });

            // Reset module registry and mock database
            jest.resetModules();
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            // Import ServerStatusService after mocking
            const { ServerStatusService } = require('../../src/services/serverStatusService');

            // Create a mock HetznerConnector that throws an error (simulating API unreachability)
            const mockHetznerConnector = {
              getServer: jest.fn().mockRejectedValue(new Error(errorMessage)),
              createServer: jest.fn(),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            };

            const service = new ServerStatusService(mockHetznerConnector as any);

            // Act - get status for the workspace
            const result = await service.getStatus(workspaceId);

            // Assert - result is not null (we have a cached record)
            expect(result).not.toBeNull();

            // Property: stale flag is true when API is unreachable
            expect(result!.stale).toBe(true);

            // Property: returned status comes from the cached DB record
            expect(result!.status).toBe(status);

            // Property: returned ipv4Address comes from the cached DB record
            expect(result!.ipv4Address).toBe(ipv4Address);

            // Property: returned serverType comes from the cached DB record
            expect(result!.serverType).toBe(serverType);

            // Property: serverId matches the cached record
            expect(result!.serverId).toBe(serverRecordId);

            // Verify the HetznerConnector.getServer was called (live refresh was attempted)
            expect(mockHetznerConnector.getServer).toHaveBeenCalledWith(hetznerServerId);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for email-to-slug derivation.
 * Feature: hetzner-server-provisioning
 */
import { deriveSlugFromEmail } from '../../src/routes/servers';

describe('Email-to-Slug Derivation Property Tests', () => {
  /**
   * Feature: hetzner-server-provisioning, Property 24: Email-to-slug derivation
   *
   * For any email address, the workspace slug derived during admin approval SHALL be
   * the email local part lowercased with non-alphanumeric characters replaced by hyphens
   * and truncated to 63 characters.
   *
   * **Validates: Requirements 8.2**
   */
  describe('Feature: hetzner-server-provisioning, Property 24: Email-to-slug derivation', () => {
    /** Arbitrary for email local parts (before the @) with varied characters */
    const emailLocalPartArb = fc.stringOf(
      fc.constantFrom(
        ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._%+-!#$&*'.split('')
      ),
      { minLength: 1, maxLength: 100 }
    );

    /** Arbitrary for email domain parts */
    const emailDomainArb = fc.stringOf(
      fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
      { minLength: 3, maxLength: 20 }
    ).map(d => `${d}.com`);

    /** Arbitrary for full email addresses */
    const emailArb = fc.tuple(emailLocalPartArb, emailDomainArb)
      .map(([local, domain]) => `${local}@${domain}`);

    it('output is always lowercase', () => {
      fc.assert(
        fc.property(emailArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          expect(slug).toBe(slug.toLowerCase());
        }),
        { numRuns: 100 }
      );
    });

    it('non-alphanumeric characters are replaced with hyphens (no other special chars remain)', () => {
      fc.assert(
        fc.property(emailArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          // Slug should only contain lowercase alphanumeric and hyphens
          expect(slug).toMatch(/^[a-z0-9-]*$|^user$/);
        }),
        { numRuns: 100 }
      );
    });

    it('result is max 63 characters', () => {
      fc.assert(
        fc.property(emailArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          expect(slug.length).toBeLessThanOrEqual(63);
        }),
        { numRuns: 100 }
      );
    });

    it('result never starts or ends with a hyphen', () => {
      fc.assert(
        fc.property(emailArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          expect(slug.startsWith('-')).toBe(false);
          expect(slug.endsWith('-')).toBe(false);
        }),
        { numRuns: 100 }
      );
    });

    it('multiple consecutive hyphens are collapsed to a single hyphen', () => {
      fc.assert(
        fc.property(emailArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          // No occurrence of two or more consecutive hyphens
          expect(slug).not.toMatch(/--/);
        }),
        { numRuns: 100 }
      );
    });

    it('returns "user" for emails with empty local part derivation', () => {
      // Edge case: emails where the local part becomes empty after processing
      const emptyLocalArb = fc.constantFrom(
        '@domain.com',
        '...@domain.com',
        '---@domain.com',
        '!!!@domain.com'
      );

      fc.assert(
        fc.property(emptyLocalArb, (email) => {
          const slug = deriveSlugFromEmail(email);
          expect(slug).toBe('user');
        }),
        { numRuns: 10 }
      );
    });
  });
});


/**
 * Property-based tests for approval idempotency.
 * Feature: hetzner-server-provisioning
 */
describe('Approval Idempotency Property Tests', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * Feature: hetzner-server-provisioning, Property 25: Approval idempotency for existing servers
   *
   * For any user who already has a Server_Record with status in
   * {provisioning, initializing, running, stopping, off}, approving the user SHALL
   * skip provisioning and return existing server details.
   *
   * **Validates: Requirements 8.5**
   */
  describe('Feature: hetzner-server-provisioning, Property 25: Approval idempotency for existing servers', () => {
    /** Arbitrary for active server statuses that should trigger idempotent behavior */
    const activeStatusArb = fc.constantFrom('provisioning', 'initializing', 'running', 'stopping', 'off');

    /** Arbitrary for user IDs (UUID-like) */
    const userIdArb = fc.uuid();

    /** Arbitrary for workspace IDs (UUID-like) */
    const workspaceIdArb = fc.uuid();

    /** Arbitrary for server record IDs (UUID-like) */
    const serverRecordIdArb = fc.uuid();

    /** Arbitrary for Hetzner server IDs (positive integers) */
    const hetznerServerIdArb = fc.integer({ min: 1, max: 999999999 });

    /** Arbitrary for IPv4 addresses */
    const ipv4Arb = fc.tuple(
      fc.integer({ min: 1, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 0, max: 255 }),
      fc.integer({ min: 1, max: 254 }),
    ).map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

    /** Arbitrary for IPv6 addresses */
    const ipv6Arb = fc.tuple(
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 }),
      fc.hexaString({ minLength: 4, maxLength: 4 }),
    ).map(([a, b, c, d]) => `${a}:${b}:${c}:${d}::1`);

    /** Arbitrary for server type names */
    const serverTypeArb = fc.constantFrom('cx22', 'cx32', 'cx42', 'cpx11', 'cpx21');

    /** Arbitrary for email addresses (used to derive workspace slug) */
    const emailArb = fc.tuple(
      fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
        { minLength: 3, maxLength: 20 },
      ),
      fc.stringOf(
        fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')),
        { minLength: 3, maxLength: 10 },
      ),
    ).map(([local, domain]) => `${local}@${domain}.com`);

    it('skips provisioning and returns existing server details when user already has a Server_Record with an active status', async () => {
      await fc.assert(
        fc.asyncProperty(
          userIdArb,
          workspaceIdArb,
          serverRecordIdArb,
          hetznerServerIdArb,
          ipv4Arb,
          ipv6Arb,
          serverTypeArb,
          activeStatusArb,
          emailArb,
          async (userId, workspaceId, serverRecordId, hetznerServerId, ipv4, ipv6, serverType, activeStatus, email) => {
            jest.resetModules();

            // Track whether provisionServer was called (it should NOT be)
            let provisionServerCalled = false;

            const mockProvisionServer = jest.fn().mockImplementation(async () => {
              provisionServerCalled = true;
              return {
                serverId: 'should-not-be-used',
                hetznerServerId: 99999,
                ipv4Address: '0.0.0.0',
                ipv6Address: '::0',
                status: 'provisioning',
                serverType: 'cx22',
              };
            });

            // Mock database query
            const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
              // SELECT user by ID
              if (text.includes('FROM users WHERE id')) {
                return {
                  rows: [{ id: userId, email, status: 'pending_approval' }],
                };
              }
              // SELECT workspace by user_id
              if (text.includes('FROM workspaces WHERE user_id')) {
                return {
                  rows: [{ id: workspaceId }],
                };
              }
              // SELECT server by workspace_id (getServerByWorkspace)
              if (text.includes('FROM hetzner_servers WHERE workspace_id')) {
                return {
                  rows: [{
                    id: serverRecordId,
                    workspace_id: workspaceId,
                    hetzner_server_id: hetznerServerId,
                    server_name: 'test-server',
                    ipv4_address: ipv4,
                    ipv6_address: ipv6,
                    server_type: serverType,
                    status: activeStatus,
                    location: 'nbg1',
                    error_output: null,
                    retry_count: 0,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  }],
                };
              }
              // UPDATE user status to 'approved'
              if (text.includes('UPDATE users SET status')) {
                return { rows: [], rowCount: 1 };
              }
              return { rows: [], rowCount: 0 };
            });

            // Mock all modules before requiring servers.ts
            jest.doMock('../../src/config/database', () => ({
              query: mockQuery,
              pool: { query: mockQuery },
            }));

            jest.doMock('../../src/config/env', () => ({
              env: {
                HETZNER_API_TOKEN: 'test-token',
                HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
                HETZNER_DEFAULT_LOCATION: 'nbg1',
                HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
                HETZNER_SSH_KEY_NAME: 'default',
              },
            }));

            jest.doMock('../../src/connectors/hetznerConnector', () => ({
              HetznerConnector: jest.fn().mockImplementation(() => ({})),
            }));

            jest.doMock('../../src/services/bootstrapService', () => ({
              BootstrapService: jest.fn().mockImplementation(() => ({})),
            }));

            jest.doMock('../../src/services/provisioningService', () => ({
              ProvisioningService: jest.fn().mockImplementation(() => ({
                provisionServer: mockProvisionServer,
                getServerByWorkspace: jest.fn().mockImplementation(async () => {
                  return {
                    id: serverRecordId,
                    workspace_id: workspaceId,
                    hetzner_server_id: hetznerServerId,
                    server_name: 'test-server',
                    ipv4_address: ipv4,
                    ipv6_address: ipv6,
                    server_type: serverType,
                    status: activeStatus,
                    location: 'nbg1',
                    error_output: null,
                    retry_count: 0,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  };
                }),
                stopServer: jest.fn(),
                startServer: jest.fn(),
                deleteServer: jest.fn(),
                retryProvision: jest.fn(),
              })),
            }));

            // Import approveUser AFTER all mocks are set up
            const { approveUser } = require('../../src/routes/servers');

            const result = await approveUser(userId);

            // Property: provisionServer should NOT have been called
            expect(provisionServerCalled).toBe(false);
            expect(mockProvisionServer).not.toHaveBeenCalled();

            // Property: result contains existing server details
            expect(result.userId).toBe(userId);
            expect(result.server.serverId).toBe(serverRecordId);
            expect(result.server.hetznerServerId).toBe(hetznerServerId);
            expect(result.server.ipv4Address).toBe(ipv4);
            expect(result.server.ipv6Address).toBe(ipv6);
            expect(result.server.status).toBe(activeStatus);
            expect(result.server.serverType).toBe(serverType);
          },
        ),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for approval rejection.
 * Feature: hetzner-server-provisioning
 */
describe('Approval Rejection Property Tests', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * Feature: hetzner-server-provisioning, Property 26: Approval rejection for invalid user state
   *
   * For any userId that does not exist or whose status is not "pending_approval",
   * the approve endpoint SHALL reject the request with an error.
   *
   * **Validates: Requirements 8.6**
   */
  describe('Feature: hetzner-server-provisioning, Property 26: Approval rejection for invalid user state', () => {
    /** Arbitrary for UUIDs (user IDs) */
    const userIdArb = fc.uuid();

    /** Arbitrary for user statuses that are NOT "pending_approval" */
    const nonPendingStatusArb = fc.constantFrom(
      'approved',
      'rejected',
      'disabled',
      'active',
      'suspended',
    );

    /** Arbitrary for email addresses */
    const emailArb = fc.emailAddress();

    it('throws ValidationError when user does not exist (empty query result)', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, async (userId) => {
          // Mock database to return empty rows (user not found)
          const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
            if (text.includes('SELECT id, email, status FROM users WHERE id')) {
              return { rows: [] };
            }
            return { rows: [], rowCount: 0 };
          });

          jest.resetModules();
          jest.doMock('../../src/config/database', () => ({
            query: mockQuery,
            pool: { query: mockQuery },
          }));

          // Mock env config
          jest.doMock('../../src/config/env', () => ({
            env: {
              HETZNER_API_TOKEN: 'test-token',
              HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
              HETZNER_DEFAULT_LOCATION: 'nbg1',
              HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
              HETZNER_SSH_KEY_NAME: 'default',
            },
          }));

          // Mock provisioning service dependencies
          jest.doMock('../../src/connectors/hetznerConnector', () => ({
            HetznerConnector: jest.fn().mockImplementation(() => ({
              createServer: jest.fn(),
              getServer: jest.fn(),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            })),
          }));

          jest.doMock('../../src/services/bootstrapService', () => ({
            BootstrapService: jest.fn().mockImplementation(() => ({
              bootstrapServer: jest.fn(),
            })),
          }));

          jest.doMock('../../src/services/serverStatusService', () => ({
            ServerStatusService: jest.fn().mockImplementation(() => ({
              getStatus: jest.fn(),
            })),
          }));

          const { approveUser } = await import('../../src/routes/servers');
          const { ValidationError } = await import('../../src/utils/errors');

          let thrownError: any = null;
          try {
            await approveUser(userId);
          } catch (e) {
            thrownError = e;
          }

          // Property: approveUser throws a ValidationError for non-existent user
          expect(thrownError).not.toBeNull();
          expect(thrownError).toBeInstanceOf(ValidationError);
          expect(thrownError.message).toContain('User not found');
        }),
        { numRuns: 100 },
      );
    }, 60000);

    it('throws ValidationError when user exists but status is not "pending_approval"', async () => {
      await fc.assert(
        fc.asyncProperty(userIdArb, nonPendingStatusArb, emailArb, async (userId, status, email) => {
          // Mock database to return a user with a non-pending_approval status
          const mockQuery = jest.fn().mockImplementation(async (text: string, params?: unknown[]) => {
            if (text.includes('SELECT id, email, status FROM users WHERE id')) {
              return { rows: [{ id: userId, email, status }] };
            }
            return { rows: [], rowCount: 0 };
          });

          jest.resetModules();
          jest.doMock('../../src/config/database', () => ({
            query: mockQuery,
            pool: { query: mockQuery },
          }));

          // Mock env config
          jest.doMock('../../src/config/env', () => ({
            env: {
              HETZNER_API_TOKEN: 'test-token',
              HETZNER_DEFAULT_SERVER_TYPE: 'cx22',
              HETZNER_DEFAULT_LOCATION: 'nbg1',
              HETZNER_DEFAULT_IMAGE: 'ubuntu-22.04',
              HETZNER_SSH_KEY_NAME: 'default',
            },
          }));

          // Mock provisioning service dependencies
          jest.doMock('../../src/connectors/hetznerConnector', () => ({
            HetznerConnector: jest.fn().mockImplementation(() => ({
              createServer: jest.fn(),
              getServer: jest.fn(),
              deleteServer: jest.fn(),
              powerAction: jest.fn(),
            })),
          }));

          jest.doMock('../../src/services/bootstrapService', () => ({
            BootstrapService: jest.fn().mockImplementation(() => ({
              bootstrapServer: jest.fn(),
            })),
          }));

          jest.doMock('../../src/services/serverStatusService', () => ({
            ServerStatusService: jest.fn().mockImplementation(() => ({
              getStatus: jest.fn(),
            })),
          }));

          const { approveUser } = await import('../../src/routes/servers');
          const { ValidationError } = await import('../../src/utils/errors');

          let thrownError: any = null;
          try {
            await approveUser(userId);
          } catch (e) {
            thrownError = e;
          }

          // Property: approveUser throws a ValidationError for non-pending_approval status
          expect(thrownError).not.toBeNull();
          expect(thrownError).toBeInstanceOf(ValidationError);
          expect(thrownError.message).toContain('User cannot be approved');
        }),
        { numRuns: 100 },
      );
    }, 60000);
  });
});


/**
 * Property-based tests for Environment Config Defaults.
 * Feature: hetzner-server-provisioning, Property 27: Environment config defaults
 *
 * For any of the environment variables HETZNER_DEFAULT_SERVER_TYPE, HETZNER_DEFAULT_LOCATION,
 * HETZNER_DEFAULT_IMAGE, or HETZNER_SSH_KEY_NAME, if the value is not set or is an empty string,
 * the Platform SHALL use the respective default values (cx22, nbg1, ubuntu-22.04, default).
 *
 * **Validates: Requirements 9.2, 9.3, 9.4, 9.6, 9.7**
 */
describe('Feature: hetzner-server-provisioning, Property 27: Environment config defaults', () => {
  beforeEach(() => {
    jest.resetModules();
    // Clean slate: remove all Hetzner env vars, then set required ones
    delete process.env.HETZNER_DEFAULT_SERVER_TYPE;
    delete process.env.HETZNER_DEFAULT_LOCATION;
    delete process.env.HETZNER_DEFAULT_IMAGE;
    delete process.env.HETZNER_SSH_KEY_NAME;
    delete process.env.HETZNER_API_TOKEN;
    // Ensure required env vars are set so loadEnvConfig doesn't throw
    process.env.DATABASE_URL = 'postgresql://localhost:5432/shoalai_test';
    process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing';
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    delete process.env.HETZNER_DEFAULT_SERVER_TYPE;
    delete process.env.HETZNER_DEFAULT_LOCATION;
    delete process.env.HETZNER_DEFAULT_IMAGE;
    delete process.env.HETZNER_SSH_KEY_NAME;
  });

  /** The env vars under test and their expected defaults */
  const envVarDefaults: Array<{ envVar: string; defaultValue: string; configKey: string }> = [
    { envVar: 'HETZNER_DEFAULT_SERVER_TYPE', defaultValue: 'cx22', configKey: 'HETZNER_DEFAULT_SERVER_TYPE' },
    { envVar: 'HETZNER_DEFAULT_LOCATION', defaultValue: 'nbg1', configKey: 'HETZNER_DEFAULT_LOCATION' },
    { envVar: 'HETZNER_DEFAULT_IMAGE', defaultValue: 'ubuntu-22.04', configKey: 'HETZNER_DEFAULT_IMAGE' },
    { envVar: 'HETZNER_SSH_KEY_NAME', defaultValue: 'default', configKey: 'HETZNER_SSH_KEY_NAME' },
  ];

  /** Arbitrary for "empty or unset" — either undefined (unset) or empty string */
  const emptyOrUnsetArb = fc.constantFrom(undefined, '');

  /** Arbitrary for non-empty config values (alphanumeric with dashes, typical for these fields) */
  const nonEmptyValueArb = fc.stringOf(
    fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789-.'.split('')),
    { minLength: 1, maxLength: 30 },
  );

  /** Arbitrary for selecting which env vars to leave empty/unset vs set */
  const envVarStateArb = fc.record({
    HETZNER_DEFAULT_SERVER_TYPE: fc.oneof(emptyOrUnsetArb, nonEmptyValueArb),
    HETZNER_DEFAULT_LOCATION: fc.oneof(emptyOrUnsetArb, nonEmptyValueArb),
    HETZNER_DEFAULT_IMAGE: fc.oneof(emptyOrUnsetArb, nonEmptyValueArb),
    HETZNER_SSH_KEY_NAME: fc.oneof(emptyOrUnsetArb, nonEmptyValueArb),
  });

  it('applies default values when env vars are empty or unset, uses provided values otherwise', async () => {
    await fc.assert(
      fc.asyncProperty(envVarStateArb, async (envState) => {
        // Set up environment based on generated state
        for (const [key, value] of Object.entries(envState)) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }

        // Re-import the env module to trigger fresh loadEnvConfig()
        jest.resetModules();
        const { env } = require('../../src/config/env');

        // Verify each env var follows the default rule
        for (const { envVar, defaultValue, configKey } of envVarDefaults) {
          const setValue = envState[envVar as keyof typeof envState];
          if (setValue === undefined || setValue === '') {
            // When unset or empty string → must use default
            expect(env[configKey]).toBe(defaultValue);
          } else {
            // When set to non-empty value → must use that value
            expect(env[configKey]).toBe(setValue);
          }
        }
      }),
      { numRuns: 100 },
    );
  }, 30000);

  it('defaults HETZNER_DEFAULT_SERVER_TYPE to "cx22" when unset or empty', () => {
    fc.assert(
      fc.property(emptyOrUnsetArb, (value) => {
        if (value === undefined) {
          delete process.env.HETZNER_DEFAULT_SERVER_TYPE;
        } else {
          process.env.HETZNER_DEFAULT_SERVER_TYPE = value;
        }

        jest.resetModules();
        const { env } = require('../../src/config/env');
        expect(env.HETZNER_DEFAULT_SERVER_TYPE).toBe('cx22');
      }),
      { numRuns: 100 },
    );
  });

  it('defaults HETZNER_DEFAULT_LOCATION to "nbg1" when unset or empty', () => {
    fc.assert(
      fc.property(emptyOrUnsetArb, (value) => {
        if (value === undefined) {
          delete process.env.HETZNER_DEFAULT_LOCATION;
        } else {
          process.env.HETZNER_DEFAULT_LOCATION = value;
        }

        jest.resetModules();
        const { env } = require('../../src/config/env');
        expect(env.HETZNER_DEFAULT_LOCATION).toBe('nbg1');
      }),
      { numRuns: 100 },
    );
  });

  it('defaults HETZNER_DEFAULT_IMAGE to "ubuntu-22.04" when unset or empty', () => {
    fc.assert(
      fc.property(emptyOrUnsetArb, (value) => {
        if (value === undefined) {
          delete process.env.HETZNER_DEFAULT_IMAGE;
        } else {
          process.env.HETZNER_DEFAULT_IMAGE = value;
        }

        jest.resetModules();
        const { env } = require('../../src/config/env');
        expect(env.HETZNER_DEFAULT_IMAGE).toBe('ubuntu-22.04');
      }),
      { numRuns: 100 },
    );
  });

  it('defaults HETZNER_SSH_KEY_NAME to "default" when unset or empty', () => {
    fc.assert(
      fc.property(emptyOrUnsetArb, (value) => {
        if (value === undefined) {
          delete process.env.HETZNER_SSH_KEY_NAME;
        } else {
          process.env.HETZNER_SSH_KEY_NAME = value;
        }

        jest.resetModules();
        const { env } = require('../../src/config/env');
        expect(env.HETZNER_SSH_KEY_NAME).toBe('default');
      }),
      { numRuns: 100 },
    );
  });

  it('uses provided non-empty values for all env vars', () => {
    fc.assert(
      fc.property(
        nonEmptyValueArb,
        nonEmptyValueArb,
        nonEmptyValueArb,
        nonEmptyValueArb,
        (serverType, location, image, sshKeyName) => {
          process.env.HETZNER_DEFAULT_SERVER_TYPE = serverType;
          process.env.HETZNER_DEFAULT_LOCATION = location;
          process.env.HETZNER_DEFAULT_IMAGE = image;
          process.env.HETZNER_SSH_KEY_NAME = sshKeyName;

          jest.resetModules();
          const { env } = require('../../src/config/env');

          expect(env.HETZNER_DEFAULT_SERVER_TYPE).toBe(serverType);
          expect(env.HETZNER_DEFAULT_LOCATION).toBe(location);
          expect(env.HETZNER_DEFAULT_IMAGE).toBe(image);
          expect(env.HETZNER_SSH_KEY_NAME).toBe(sshKeyName);
        },
      ),
      { numRuns: 100 },
    );
  });
});
