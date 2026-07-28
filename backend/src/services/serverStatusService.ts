/**
 * ServerStatusService - Manages server status queries with 60-second cache invalidation.
 *
 * Queries the database for cached server status, refreshes from Hetzner API
 * when the cache is stale (>60s), and provides deployment readiness information.
 */

import { query } from '../config/database';
import { HetznerConnector } from '../connectors/hetznerConnector';
import { ServerRecord, ServerStatus } from '../types/server';

// --- Constants ---

const CACHE_INVALIDATION_THRESHOLD_MS = 60 * 1000; // 60 seconds

// --- Interfaces ---

export interface ServerStatusResponse {
  serverId: string;
  status: ServerStatus;
  ipv4Address: string | null;
  serverType: string;
  deploymentReady: boolean;
  statusMessage: string;
  stale: boolean;
  lastUpdated: string;
}

// --- ServerStatusService Class ---

export class ServerStatusService {
  private readonly hetznerConnector: HetznerConnector;

  constructor(hetznerConnector: HetznerConnector) {
    this.hetznerConnector = hetznerConnector;
  }

  /**
   * Gets the current status of a workspace's server.
   *
   * Logic:
   * 1. Query hetzner_servers WHERE workspace_id = $1
   * 2. If no rows → return null (Requirement 4.6)
   * 3. Check updated_at age:
   *    - If > 60 seconds: query Hetzner API for live status
   *      - On success: update the DB record with new status and updated_at = NOW()
   *      - On failure: set stale = true and use cached data (Requirement 4.7)
   * 4. Determine deploymentReady based on status
   * 5. Return ServerStatusResponse
   */
  async getStatus(workspaceId: string): Promise<ServerStatusResponse | null> {
    // Step 1: Query the database for the server record
    const result = await query(
      `SELECT id, workspace_id, hetzner_server_id, server_name, ipv4_address, ipv6_address,
              server_type, status, location, error_output, retry_count, created_at, updated_at
       FROM hetzner_servers WHERE workspace_id = $1`,
      [workspaceId],
    );

    // Step 2: No record found
    if (result.rows.length === 0) {
      return null;
    }

    const serverRecord = result.rows[0] as ServerRecord;
    let stale = false;
    let currentStatus: ServerStatus = serverRecord.status;

    // Step 3: Check if cached data is stale
    const updatedAt = new Date(serverRecord.updated_at);
    const ageMs = Date.now() - updatedAt.getTime();

    if (ageMs > CACHE_INVALIDATION_THRESHOLD_MS && serverRecord.hetzner_server_id !== null) {
      try {
        // Query Hetzner API for live status
        const liveServer = await this.hetznerConnector.getServer(serverRecord.hetzner_server_id);
        const liveStatus = this.mapHetznerStatus(liveServer.status);

        // Update the DB record with the fresh status
        await query(
          `UPDATE hetzner_servers SET status = $1, updated_at = NOW() WHERE id = $2`,
          [liveStatus, serverRecord.id],
        );

        currentStatus = liveStatus;
      } catch {
        // Hetzner API unreachable — mark as stale and use cached data
        stale = true;
      }
    }

    // Step 4: Determine deployment readiness and status message
    const { deploymentReady, statusMessage } = this.getDeploymentInfo(currentStatus);

    // Step 5: Return response
    return {
      serverId: serverRecord.id,
      status: currentStatus,
      ipv4Address: serverRecord.ipv4_address,
      serverType: serverRecord.server_type,
      deploymentReady,
      statusMessage,
      stale,
      lastUpdated: serverRecord.updated_at,
    };
  }

  /**
   * Maps a Hetzner API status string to our ServerStatus type.
   * Unknown statuses default to 'error'.
   */
  private mapHetznerStatus(hetznerStatus: string): ServerStatus {
    const statusMap: Record<string, ServerStatus> = {
      running: 'running',
      initializing: 'initializing',
      starting: 'initializing',
      stopping: 'stopping',
      off: 'off',
      deleting: 'deleting',
      migrating: 'initializing',
      rebuilding: 'initializing',
    };

    return statusMap[hetznerStatus] || 'error';
  }

  /**
   * Determines deployment readiness and status message based on server status.
   *
   * - "running" → deploymentReady: true (Req 4.3)
   * - "initializing" → deploymentReady: false, message: "Server is being prepared" (Req 4.4)
   * - "stopping", "off", "deleting", "error" → deploymentReady: false, message includes status (Req 4.5)
   */
  private getDeploymentInfo(status: ServerStatus): { deploymentReady: boolean; statusMessage: string } {
    switch (status) {
      case 'running':
        return {
          deploymentReady: true,
          statusMessage: 'Server is running and ready for deployments',
        };

      case 'initializing':
      case 'provisioning':
        return {
          deploymentReady: false,
          statusMessage: 'Server is being prepared',
        };

      case 'stopping':
        return {
          deploymentReady: false,
          statusMessage: 'Server is stopping — currently unavailable for deployments',
        };

      case 'off':
        return {
          deploymentReady: false,
          statusMessage: 'Server is off — currently unavailable for deployments',
        };

      case 'deleting':
        return {
          deploymentReady: false,
          statusMessage: 'Server is being deleted — currently unavailable for deployments',
        };

      case 'error':
        return {
          deploymentReady: false,
          statusMessage: 'Server is in error state — currently unavailable for deployments',
        };

      default:
        return {
          deploymentReady: false,
          statusMessage: `Server status is ${status} — currently unavailable for deployments`,
        };
    }
  }
}
