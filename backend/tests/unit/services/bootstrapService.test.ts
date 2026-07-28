import { BootstrapService, SshExecutor } from '../../../src/services/bootstrapService';

jest.mock('../../../src/config/env', () => ({
  env: { ACME_EMAIL: 'test@example.com' },
}));

describe('BootstrapService', () => {
  let mockSshExecutor: jest.MockedFunction<SshExecutor>;

  beforeEach(() => {
    jest.useFakeTimers();
    mockSshExecutor = jest.fn();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('5-minute bootstrap timeout - Requirement 10.8', () => {
    it('should return { success: false } with timeout error if bootstrap does not complete within 5 minutes', async () => {
      // SSH connectivity test succeeds immediately
      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        if (command === 'echo connected') {
          return Promise.resolve({ stdout: 'connected', stderr: '' });
        }

        // Bootstrap script and verification commands hang indefinitely
        // They never resolve within the timeout
        return new Promise((resolve, reject) => {
          // Simulate the SSH executor rejecting after its own timeout expires
          const timer = setTimeout(() => {
            reject(new Error('Command timed out'));
          }, timeoutMs);
          // Allow fake timers to trigger this
          timer.unref?.();
        });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('1.2.3.4', 'my-ssh-key');

      // Advance time past the 5-minute total timeout
      // The bootstrap script is given remainingTime from the 5-min budget.
      // After SSH connectivity succeeds, remaining time ≈ 300000ms.
      // The SSH executor will timeout after that duration.
      await jest.advanceTimersByTimeAsync(300_000 + 1000);

      const result = await promise;

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('timed out');
    });

    it('should respect the total 5-minute budget across SSH retries and script execution', async () => {
      let callCount = 0;

      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        callCount++;
        if (command === 'echo connected') {
          // First connectivity attempt fails, second succeeds
          if (callCount === 1) {
            return Promise.reject(new Error('Connection refused'));
          }
          return Promise.resolve({ stdout: 'connected', stderr: '' });
        }

        // Script hangs and times out
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('Command timed out'));
          }, timeoutMs);
          timer.unref?.();
        });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('1.2.3.4', 'my-ssh-key');

      // Advance through the 10s retry interval + remaining script timeout
      await jest.advanceTimersByTimeAsync(320_000);

      const result = await promise;

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('SSH connection retries (3 attempts, 10s intervals) - Requirement 10.1', () => {
    it('should retry SSH connectivity up to 3 times with 10-second intervals', async () => {
      let attempt = 0;

      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        if (command === 'echo connected') {
          attempt++;
          if (attempt < 3) {
            return Promise.reject(new Error(`Connection refused (attempt ${attempt})`));
          }
          // Third attempt succeeds
          return Promise.resolve({ stdout: 'connected', stderr: '' });
        }

        // Bootstrap script succeeds
        if (command.includes('base64')) {
          return Promise.resolve({ stdout: 'BOOTSTRAP_COMPLETE', stderr: '' });
        }

        // Verification commands succeed
        return Promise.resolve({ stdout: 'ok', stderr: '' });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('5.6.7.8', 'test-key');

      // Advance through the retry intervals (2 retries × 10s each)
      await jest.advanceTimersByTimeAsync(20_000);

      const result = await promise;

      expect(result.success).toBe(true);
      // Verify 3 connectivity attempts were made
      expect(attempt).toBe(3);
    });

    it('should wait 10 seconds between SSH retry attempts', async () => {
      const connectAttemptTimes: number[] = [];

      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        if (command === 'echo connected') {
          connectAttemptTimes.push(Date.now());
          if (connectAttemptTimes.length < 3) {
            return Promise.reject(new Error('Connection refused'));
          }
          return Promise.resolve({ stdout: 'connected', stderr: '' });
        }

        // All subsequent commands succeed
        return Promise.resolve({ stdout: 'ok', stderr: '' });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('5.6.7.8', 'test-key');

      // Advance through the retry intervals
      await jest.advanceTimersByTimeAsync(25_000);

      await promise;

      expect(connectAttemptTimes.length).toBe(3);
      // Verify ~10s intervals between attempts
      const interval1 = connectAttemptTimes[1] - connectAttemptTimes[0];
      const interval2 = connectAttemptTimes[2] - connectAttemptTimes[1];
      expect(interval1).toBe(10_000);
      expect(interval2).toBe(10_000);
    });

    it('should return { success: false } with connection error when all 3 attempts fail', async () => {
      let attempt = 0;

      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        if (command === 'echo connected') {
          attempt++;
          return Promise.reject(new Error(`Connection refused (attempt ${attempt})`));
        }
        return Promise.resolve({ stdout: '', stderr: '' });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('9.9.9.9', 'test-key');

      // Advance through all retry intervals (2 intervals × 10s)
      await jest.advanceTimersByTimeAsync(25_000);

      const result = await promise;

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('Failed to establish SSH connection');
      expect(result.error).toContain('3 attempts');
      // Verify exactly 3 attempts were made
      expect(attempt).toBe(3);
    });

    it('should succeed on first attempt if SSH connects immediately', async () => {
      mockSshExecutor.mockImplementation((ip, key, command, timeoutMs) => {
        if (command === 'echo connected') {
          return Promise.resolve({ stdout: 'connected', stderr: '' });
        }
        // All subsequent commands succeed
        return Promise.resolve({ stdout: 'BOOTSTRAP_COMPLETE\n', stderr: '' });
      });

      const service = new BootstrapService(mockSshExecutor);
      const promise = service.bootstrapServer('10.10.10.10', 'test-key');

      // No need to advance much time since it succeeds immediately
      await jest.advanceTimersByTimeAsync(100);

      const result = await promise;

      expect(result.success).toBe(true);
      expect(result.output).toBeDefined();
    });
  });
});
