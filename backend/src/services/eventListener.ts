import Docker from 'dockerode';
import { env } from '../config/env';
import { query } from '../config/database';
import * as memoryService from './memoryService';

/**
 * Docker Event Listener Service
 *
 * Subscribes to Docker system events filtered for OOM (out-of-memory) kills.
 * When an OOM event is detected:
 *   1. Identifies the affected AppInstance by matching swarm_service_id
 *   2. Updates the instance status to "error"
 *   3. Calls memoryService.release() to reclaim the memory budget
 *
 * This ensures the platform remains aware of resource exhaustion events
 * and frees up budget for new deployments (Requirements 8.4, 8.5).
 */

let dockerInstance: Docker | null = null;
let eventStream: NodeJS.ReadableStream | null = null;
let isListening = false;

function getDocker(): Docker {
  if (!dockerInstance) {
    dockerInstance = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
  }
  return dockerInstance;
}

/**
 * Handles a single OOM event from Docker.
 * Looks up the AppInstance by matching the container's service ID labels,
 * updates the status to "error", and releases the memory budget.
 */
export async function handleOomEvent(event: {
  id?: string;
  Actor?: { ID?: string; Attributes?: Record<string, string> };
}): Promise<void> {
  const containerId = event.Actor?.ID || event.id || '';
  const serviceId =
    event.Actor?.Attributes?.['com.docker.swarm.service.id'] || '';

  if (!serviceId && !containerId) {
    console.warn('[EventListener] OOM event received but no container/service ID found');
    return;
  }

  try {
    // Try to find the AppInstance by swarm_service_id
    let result;
    if (serviceId) {
      result = await query(
        `SELECT id, status FROM app_instances WHERE swarm_service_id = $1`,
        [serviceId]
      );
    }

    // If not found by service ID, try by checking container associations
    if ((!result || result.rows.length === 0) && containerId) {
      // Containers in Swarm carry a label with the service name
      const serviceName =
        event.Actor?.Attributes?.['com.docker.swarm.service.name'] || '';
      if (serviceName) {
        result = await query(
          `SELECT id, status FROM app_instances WHERE swarm_service_id = $1`,
          [serviceName]
        );
      }
    }

    if (!result || result.rows.length === 0) {
      console.warn(
        `[EventListener] OOM event for container ${containerId} (service: ${serviceId}) ` +
          'but no matching AppInstance found — may be an infrastructure container'
      );
      return;
    }

    const instance = result.rows[0];

    // Only update if the instance isn't already in "error" state
    if (instance.status === 'error') {
      console.log(
        `[EventListener] AppInstance ${instance.id} already in "error" state, skipping`
      );
      return;
    }

    // Update the instance status to "error"
    await query(
      `UPDATE app_instances SET status = 'error', updated_at = NOW() WHERE id = $1`,
      [instance.id]
    );

    // Release the memory budget so it becomes available for new deployments
    await memoryService.release(instance.id);

    console.log(
      `[EventListener] OOM kill detected for AppInstance ${instance.id} ` +
        `(service: ${serviceId}). Status set to "error", memory budget released.`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(
      `[EventListener] Error handling OOM event for container ${containerId}: ${message}`
    );
  }
}

/**
 * Starts the Docker event listener. Subscribes to container events
 * filtered by the "oom" action.
 *
 * This should be called during application boot.
 */
export async function startEventListener(): Promise<void> {
  if (isListening) {
    console.log('[EventListener] Already listening for Docker events');
    return;
  }

  const docker = getDocker();

  try {
    const stream = await docker.getEvents({
      filters: {
        type: ['container'],
        event: ['oom'],
      },
    });

    eventStream = stream;
    isListening = true;

    stream.on('data', (chunk: Buffer) => {
      try {
        const event = JSON.parse(chunk.toString());
        // Fire and forget — errors are handled inside handleOomEvent
        handleOomEvent(event).catch((err) => {
          console.error('[EventListener] Unhandled error in OOM handler:', err);
        });
      } catch (parseError) {
        console.error('[EventListener] Failed to parse Docker event:', parseError);
      }
    });

    stream.on('error', (err: Error) => {
      console.error('[EventListener] Docker event stream error:', err.message);
      isListening = false;
      eventStream = null;

      // Attempt to reconnect after a delay
      setTimeout(() => {
        console.log('[EventListener] Attempting to reconnect...');
        startEventListener().catch((reconnectErr) => {
          console.error('[EventListener] Reconnection failed:', reconnectErr);
        });
      }, 5000);
    });

    stream.on('end', () => {
      console.log('[EventListener] Docker event stream ended');
      isListening = false;
      eventStream = null;
    });

    console.log('[EventListener] Started listening for Docker OOM events');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[EventListener] Failed to start event listener: ${message}`);
    isListening = false;
    throw error;
  }
}

/**
 * Stops the Docker event listener for graceful shutdown.
 */
export function stopEventListener(): void {
  if (eventStream) {
    // Destroy the stream to close the connection
    if ('destroy' in eventStream && typeof (eventStream as any).destroy === 'function') {
      (eventStream as any).destroy();
    }
    eventStream = null;
  }
  isListening = false;
  console.log('[EventListener] Stopped listening for Docker events');
}

/**
 * Returns whether the event listener is currently active.
 */
export function isEventListenerActive(): boolean {
  return isListening;
}

// --- Test Helpers ---

/**
 * For testing: allow injecting a mock Docker instance.
 */
export function _setDockerInstance(docker: Docker | null): void {
  dockerInstance = docker;
}

/**
 * For testing: reset the internal state.
 */
export function _reset(): void {
  stopEventListener();
  dockerInstance = null;
}
