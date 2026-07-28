import { HetznerConnector } from '../../../src/connectors/hetznerConnector';
import { HetznerConnectorConfig } from '../../../src/types/server';
import { HetznerApiError } from '../../../src/utils/errors';

// Mock global fetch
const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe('HetznerConnector', () => {
  let connector: HetznerConnector;
  const config: HetznerConnectorConfig = {
    apiToken: 'test-hetzner-token',
    baseUrl: 'https://api.hetzner.cloud/v1',
    timeoutMs: 30000,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    connector = new HetznerConnector(config);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('30-second timeout configuration', () => {
    it('should pass an AbortSignal to fetch for timeout enforcement', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ server: { id: 1, name: 'test', status: 'running', public_net: { ipv4: { ip: '1.2.3.4' }, ipv6: { ip: '::1' } }, server_type: { name: 'cx22' } } }),
      });

      await connector.getServer(1);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          signal: expect.any(AbortSignal),
        }),
      );
    });

    it('should throw HetznerApiError with timeout message when AbortError occurs', async () => {
      // Simulate fetch rejecting with AbortError (as if the signal was triggered by the timeout)
      mockFetch.mockImplementation(() => {
        const abortError = new Error('The operation was aborted');
        abortError.name = 'AbortError';
        return Promise.reject(abortError);
      });

      const promise = connector.getServer(123);

      // Attach the assertion to the promise immediately so rejection is handled
      const assertion = promise.then(
        () => { throw new Error('Expected promise to reject'); },
        (error: Error) => {
          expect(error.name).toBe('HetznerApiError');
          expect(error.message).toContain('timed out after 30000ms');
        },
      );

      // Advance past all retry backoff delays (1s + 2s + 4s = 7s)
      await jest.advanceTimersByTimeAsync(40000);
      await assertion;
    });

    it('should use the configured timeoutMs value in the error message', async () => {
      mockFetch.mockImplementation(() => {
        const abortError = new Error('The operation was aborted');
        abortError.name = 'AbortError';
        return Promise.reject(abortError);
      });

      const customConnector = new HetznerConnector({
        apiToken: 'token',
        baseUrl: 'https://api.hetzner.cloud/v1',
        timeoutMs: 5000,
      });

      const promise = customConnector.getServer(123);

      const assertion = promise.then(
        () => { throw new Error('Expected promise to reject'); },
        (error: Error) => {
          expect(error.name).toBe('HetznerApiError');
          expect(error.message).toContain('timed out after 5000ms');
        },
      );

      await jest.advanceTimersByTimeAsync(15000);
      await assertion;
    });

    it('should default to 30000ms timeout when timeoutMs is not specified', async () => {
      const defaultConnector = new HetznerConnector({
        apiToken: 'token',
      });

      mockFetch.mockImplementation(() => {
        const abortError = new Error('The operation was aborted');
        abortError.name = 'AbortError';
        return Promise.reject(abortError);
      });

      const promise = defaultConnector.getServer(1);

      const assertion = promise.then(
        () => { throw new Error('Expected promise to reject'); },
        (error: Error) => {
          expect(error.name).toBe('HetznerApiError');
          expect(error.message).toContain('timed out after 30000ms');
        },
      );

      await jest.advanceTimersByTimeAsync(40000);
      await assertion;
    });
  });

  describe('Power actions (power_on, power_off, shutdown)', () => {
    const mockActionResponse = {
      action: {
        id: 42,
        status: 'running',
        progress: 0,
      },
    };

    it('should send POST to /servers/{id}/actions/poweron for power_on action', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockActionResponse,
      });

      const result = await connector.powerAction(456, 'poweron');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.hetzner.cloud/v1/servers/456/actions/poweron',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-hetzner-token',
            'Content-Type': 'application/json',
          }),
        }),
      );
      expect(result).toEqual(mockActionResponse);
    });

    it('should send POST to /servers/{id}/actions/poweroff for power_off action', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockActionResponse,
      });

      const result = await connector.powerAction(789, 'poweroff');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.hetzner.cloud/v1/servers/789/actions/poweroff',
        expect.objectContaining({
          method: 'POST',
        }),
      );
      expect(result).toEqual(mockActionResponse);
    });

    it('should send POST to /servers/{id}/actions/shutdown for shutdown action', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockActionResponse,
      });

      const result = await connector.powerAction(101, 'shutdown');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.hetzner.cloud/v1/servers/101/actions/shutdown',
        expect.objectContaining({
          method: 'POST',
        }),
      );
      expect(result).toEqual(mockActionResponse);
    });

    it('should return the HetznerActionResponse from power actions', async () => {
      const responsePayload = {
        action: {
          id: 99,
          status: 'success',
          progress: 100,
        },
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => responsePayload,
      });

      const result = await connector.powerAction(555, 'poweron');

      expect(result.action.id).toBe(99);
      expect(result.action.status).toBe('success');
      expect(result.action.progress).toBe(100);
    });
  });

  describe('Server deletion confirmation', () => {
    const mockDeleteResponse = {
      action: {
        id: 77,
        status: 'running',
        progress: 0,
      },
    };

    it('should send DELETE to /servers/{id}', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockDeleteResponse,
      });

      const result = await connector.deleteServer(321);

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.hetzner.cloud/v1/servers/321',
        expect.objectContaining({
          method: 'DELETE',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-hetzner-token',
            'Content-Type': 'application/json',
          }),
        }),
      );
      expect(result).toEqual(mockDeleteResponse);
    });

    it('should return HetznerActionResponse from deletion', async () => {
      const responsePayload = {
        action: {
          id: 88,
          status: 'success',
          progress: 100,
        },
      };

      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => responsePayload,
      });

      const result = await connector.deleteServer(999);

      expect(result.action.id).toBe(88);
      expect(result.action.status).toBe('success');
      expect(result.action.progress).toBe(100);
    });

    it('should not include a body in DELETE requests', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => mockDeleteResponse,
      });

      await connector.deleteServer(100);

      const callArgs = mockFetch.mock.calls[0][1];
      expect(callArgs.body).toBeUndefined();
    });
  });
});
