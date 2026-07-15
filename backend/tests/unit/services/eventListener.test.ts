import { EventEmitter } from 'events';
import {
  handleOomEvent,
  startEventListener,
  stopEventListener,
  isEventListenerActive,
  _setDockerInstance,
  _reset,
} from '../../../src/services/eventListener';

// Mock database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

// Mock memoryService module
jest.mock('../../../src/services/memoryService', () => ({
  release: jest.fn(),
}));

// Mock env
jest.mock('../../../src/config/env', () => ({
  env: {
    DOCKER_SOCKET_PATH: '/var/run/docker.sock',
    NODE_ENV: 'test',
  },
}));

import { query } from '../../../src/config/database';
import * as memoryService from '../../../src/services/memoryService';

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockRelease = memoryService.release as jest.MockedFunction<typeof memoryService.release>;

describe('EventListener Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    _reset();
  });

  afterEach(() => {
    _reset();
  });

  describe('handleOomEvent', () => {
    it('should update instance status to "error" and release memory on OOM event', async () => {
      const instanceId = 'test-instance-123';
      const serviceId = 'swarm-service-456';

      mockQuery
        // First call: find instance by service ID
        .mockResolvedValueOnce({
          rows: [{ id: instanceId, status: 'running' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        // Second call: update status to error
        .mockResolvedValueOnce({
          rows: [],
          rowCount: 1,
          command: 'UPDATE',
          oid: 0,
          fields: [],
        } as any);

      mockRelease.mockResolvedValueOnce(undefined);

      await handleOomEvent({
        id: 'container-789',
        Actor: {
          ID: 'container-789',
          Attributes: {
            'com.docker.swarm.service.id': serviceId,
          },
        },
      });

      // Verify it searched for the instance by swarm_service_id
      expect(mockQuery).toHaveBeenCalledWith(
        `SELECT id, status FROM app_instances WHERE swarm_service_id = $1`,
        [serviceId]
      );

      // Verify it updated the status to "error"
      expect(mockQuery).toHaveBeenCalledWith(
        `UPDATE app_instances SET status = 'error', updated_at = NOW() WHERE id = $1`,
        [instanceId]
      );

      // Verify memory was released
      expect(mockRelease).toHaveBeenCalledWith(instanceId);
    });

    it('should skip update if instance is already in "error" state', async () => {
      const instanceId = 'test-instance-123';
      const serviceId = 'swarm-service-456';

      mockQuery.mockResolvedValueOnce({
        rows: [{ id: instanceId, status: 'error' }],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      await handleOomEvent({
        Actor: {
          ID: 'container-789',
          Attributes: {
            'com.docker.swarm.service.id': serviceId,
          },
        },
      });

      // Should only call SELECT, not UPDATE
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockRelease).not.toHaveBeenCalled();
    });

    it('should log warning if no matching AppInstance found', async () => {
      const serviceId = 'unknown-service';
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      mockQuery.mockResolvedValueOnce({
        rows: [],
        rowCount: 0,
        command: 'SELECT',
        oid: 0,
        fields: [],
      } as any);

      await handleOomEvent({
        Actor: {
          ID: 'container-789',
          Attributes: {
            'com.docker.swarm.service.id': serviceId,
          },
        },
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('no matching AppInstance found')
      );
      expect(mockRelease).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should log warning when no container or service ID in event', async () => {
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      await handleOomEvent({});

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('no container/service ID found')
      );
      expect(mockQuery).not.toHaveBeenCalled();
      expect(mockRelease).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should try finding instance by service name if service ID lookup fails', async () => {
      const instanceId = 'test-instance-123';
      const serviceName = 'twenty-ws1';

      mockQuery
        // First call by service ID: no result
        .mockResolvedValueOnce({
          rows: [],
          rowCount: 0,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        // Second call by service name: found
        .mockResolvedValueOnce({
          rows: [{ id: instanceId, status: 'running' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        // Third call: update status
        .mockResolvedValueOnce({
          rows: [],
          rowCount: 1,
          command: 'UPDATE',
          oid: 0,
          fields: [],
        } as any);

      mockRelease.mockResolvedValueOnce(undefined);

      await handleOomEvent({
        id: 'container-789',
        Actor: {
          ID: 'container-789',
          Attributes: {
            'com.docker.swarm.service.id': 'unknown-id',
            'com.docker.swarm.service.name': serviceName,
          },
        },
      });

      // Should try searching by service name
      expect(mockQuery).toHaveBeenCalledWith(
        `SELECT id, status FROM app_instances WHERE swarm_service_id = $1`,
        [serviceName]
      );

      // Should update and release
      expect(mockQuery).toHaveBeenCalledWith(
        `UPDATE app_instances SET status = 'error', updated_at = NOW() WHERE id = $1`,
        [instanceId]
      );
      expect(mockRelease).toHaveBeenCalledWith(instanceId);
    });

    it('should handle database errors gracefully without throwing', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      mockQuery.mockRejectedValueOnce(new Error('Database connection lost'));

      // Should not throw
      await expect(
        handleOomEvent({
          Actor: {
            ID: 'container-789',
            Attributes: {
              'com.docker.swarm.service.id': 'some-service',
            },
          },
        })
      ).resolves.toBeUndefined();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error handling OOM event')
      );

      consoleSpy.mockRestore();
    });
  });

  describe('startEventListener', () => {
    it('should subscribe to Docker OOM events', async () => {
      const mockStream = new EventEmitter();
      const mockDocker = {
        getEvents: jest.fn().mockResolvedValue(mockStream),
      };

      _setDockerInstance(mockDocker as any);

      await startEventListener();

      expect(mockDocker.getEvents).toHaveBeenCalledWith({
        filters: {
          type: ['container'],
          event: ['oom'],
        },
      });
      expect(isEventListenerActive()).toBe(true);
    });

    it('should not start if already listening', async () => {
      const mockStream = new EventEmitter();
      const mockDocker = {
        getEvents: jest.fn().mockResolvedValue(mockStream),
      };

      _setDockerInstance(mockDocker as any);

      await startEventListener();
      await startEventListener(); // second call

      // Only called once
      expect(mockDocker.getEvents).toHaveBeenCalledTimes(1);
    });

    it('should process incoming OOM events from the stream', async () => {
      const mockStream = new EventEmitter();
      const mockDocker = {
        getEvents: jest.fn().mockResolvedValue(mockStream),
      };

      _setDockerInstance(mockDocker as any);

      const instanceId = 'instance-abc';
      const serviceId = 'service-xyz';

      mockQuery
        .mockResolvedValueOnce({
          rows: [{ id: instanceId, status: 'running' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        .mockResolvedValueOnce({
          rows: [],
          rowCount: 1,
          command: 'UPDATE',
          oid: 0,
          fields: [],
        } as any);

      mockRelease.mockResolvedValueOnce(undefined);

      await startEventListener();

      // Emit a mock OOM event
      const event = {
        Type: 'container',
        Action: 'oom',
        Actor: {
          ID: 'container-123',
          Attributes: {
            'com.docker.swarm.service.id': serviceId,
          },
        },
      };

      mockStream.emit('data', Buffer.from(JSON.stringify(event)));

      // Wait for async handling
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockQuery).toHaveBeenCalledWith(
        `SELECT id, status FROM app_instances WHERE swarm_service_id = $1`,
        [serviceId]
      );
      expect(mockRelease).toHaveBeenCalledWith(instanceId);
    });

    it('should handle stream errors and attempt reconnection', async () => {
      jest.useFakeTimers();
      const mockStream = new EventEmitter();
      const mockDocker = {
        getEvents: jest.fn().mockResolvedValue(mockStream),
      };

      _setDockerInstance(mockDocker as any);
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      const consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();

      await startEventListener();
      expect(isEventListenerActive()).toBe(true);

      // Emit an error on the stream
      mockStream.emit('error', new Error('Connection reset'));

      expect(isEventListenerActive()).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Docker event stream error'),
        expect.anything()
      );

      consoleSpy.mockRestore();
      consoleLogSpy.mockRestore();
      jest.useRealTimers();
    });

    it('should throw if Docker getEvents fails', async () => {
      const mockDocker = {
        getEvents: jest.fn().mockRejectedValue(new Error('Docker socket not found')),
      };

      _setDockerInstance(mockDocker as any);

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      await expect(startEventListener()).rejects.toThrow('Docker socket not found');
      expect(isEventListenerActive()).toBe(false);

      consoleSpy.mockRestore();
    });
  });

  describe('stopEventListener', () => {
    it('should stop listening and destroy the stream', async () => {
      const mockStream = new EventEmitter();
      (mockStream as any).destroy = jest.fn();
      const mockDocker = {
        getEvents: jest.fn().mockResolvedValue(mockStream),
      };

      _setDockerInstance(mockDocker as any);

      await startEventListener();
      expect(isEventListenerActive()).toBe(true);

      stopEventListener();

      expect(isEventListenerActive()).toBe(false);
      expect((mockStream as any).destroy).toHaveBeenCalled();
    });

    it('should be safe to call when not listening', () => {
      // Should not throw
      expect(() => stopEventListener()).not.toThrow();
      expect(isEventListenerActive()).toBe(false);
    });
  });
});
