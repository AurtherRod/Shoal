/**
 * ProvisioningService - Orchestrates Hetzner Cloud server lifecycle management.
 *
 * Handles server provisioning, start/stop/delete actions, polling for status,
 * and coordinates with BootstrapService for initial server setup.
 */

import { query } from '../config/database';
import { HetznerConnector } from '../connectors/hetznerConnector';
import { env } from '../config/env';
import { createDnsRecord } from './cloudflareService';
import {
  ServerRecord,
  ServerStatus,
  HetznerServerCreateParams,
} from '../types/server';
import {
  ConflictError,
  NotFoundError,
  HetznerApiError,
  ProvisioningTimeoutError,
  DatabaseError,
} from '../utils/errors';

// --- Interfaces ---

export interface ProvisionServerResult {
  serverId: string;
  hetznerServerId: number;
  ipv4Address: string;
  ipv6Address: string;
  status: ServerStatus;
  serverType: string;
}

export interface ServerActionResult {
  serverId: string;
  status: ServerStatus;
  action: string;
}

export interface BootstrapServiceInterface {
  bootstrapServer(ipv4Address: string, sshKeyName: string): Promise<{ success: boolean; output?: string; error?: string }>;
}

// --- Action Lock ---

interface ActionLock {
  action: string;
  startedAt: Date;
}

const ACTION_LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const POLL_INTERVAL_MS = 10 * 1000; // 10 seconds
const POLL_MAX_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const MAX_RETRY_ATTEMPTS = 3;
const MAX_ERROR_OUTPUT_LENGTH = 10000;

// --- ProvisioningService Class ---

export class ProvisioningService {
  private readonly hetznerConnector: HetznerConnector;
  private readonly bootstrapService: BootstrapServiceInterface;
  private readonly actionLocks: Map<string, ActionLock> = new Map();

  constructor(
    hetznerConnector: HetznerConnector,
    bootstrapService: BootstrapServiceInterface,
  ) {
    this.hetznerConnector = hetznerConnector;
    this.bootstrapService = bootstrapService;
  }

  /**
   * Provisions a new Hetzner Cloud server for a workspace.
   *
   * Flow:
   * 1. Insert Server_Record with status "provisioning"
   * 2. Call HetznerConnector.createServer()
   * 3. On success: store Hetzner server ID, IPv4, IPv6; update status to "initializing"
   * 4. Poll Hetzner API every 10s for up to 5 minutes until server reports "running"
   * 5. Once running: trigger BootstrapService.bootstrapServer()
   * 6. On bootstrap success: update status to "running"
   * 7. On any failure: update status to "error", store failure reason
   */
  async provisionServer(workspaceId: string, serverType: string): Promise<ProvisionServerResult> {
    // Get workspace slug for server naming
    const workspaceResult = await query(
      'SELECT slug FROM workspaces WHERE id = $1',
      [workspaceId],
    );

    if (workspaceResult.rows.length === 0) {
      throw new NotFoundError('Workspace not found', { workspaceId });
    }

    const workspaceSlug = workspaceResult.rows[0].slug;
    const serverName = `${workspaceSlug}-server`;

    // Step 1: Insert Server_Record with status "provisioning"
    const insertResult = await query(
      `INSERT INTO hetzner_servers (workspace_id, server_name, server_type, status, location)
       VALUES ($1, $2, $3, 'provisioning', $4)
       RETURNING id`,
      [workspaceId, serverName, serverType, env.HETZNER_DEFAULT_LOCATION],
    );

    const serverId = insertResult.rows[0].id;

    try {
      // Step 2: Call HetznerConnector.createServer()
      const createParams: HetznerServerCreateParams = {
        name: serverName,
        server_type: serverType,
        image: env.HETZNER_DEFAULT_IMAGE,
        location: env.HETZNER_DEFAULT_LOCATION,
        ssh_keys: [env.HETZNER_SSH_KEY_NAME],
      };

      const hetznerResponse = await this.hetznerConnector.createServer(createParams);

      // Step 3: Store Hetzner server ID, IPs; update status to "initializing"
      const ipv4Address = hetznerResponse.public_net.ipv4.ip;
      const ipv6Address = hetznerResponse.public_net.ipv6.ip;

      await query(
        `UPDATE hetzner_servers
         SET hetzner_server_id = $1, ipv4_address = $2, ipv6_address = $3, status = 'initializing', updated_at = NOW()
         WHERE id = $4`,
        [hetznerResponse.id, ipv4Address, ipv6Address, serverId],
      );

      // Step 4: Poll until running or timeout
      await this.pollUntilRunning(hetznerResponse.id, serverId);

      // Step 5: Trigger bootstrap
      const bootstrapResult = await this.bootstrapService.bootstrapServer(
        ipv4Address,
        env.HETZNER_SSH_KEY_NAME,
      );

      if (!bootstrapResult.success) {
        const errorOutput = this.truncateOutput(bootstrapResult.error || bootstrapResult.output || 'Bootstrap failed');
        await this.updateServerError(serverId, errorOutput);
        throw new HetznerApiError('Bootstrap failed', { serverId, error: errorOutput });
      }

      // Step 6: Update status to "running"
      await query(
        `UPDATE hetzner_servers SET status = 'running', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      // Step 7: Create wildcard DNS record (*.workspace-slug.domain → server IP)
      if (env.DOMAIN && env.CF_DNS_API_TOKEN && ipv4Address) {
        createDnsRecord(`*.${workspaceSlug}`, ipv4Address).catch((err) => {
          console.error(`[DNS] Failed to create wildcard record for ${workspaceSlug}: ${err}`);
        });
      }

      return {
        serverId,
        hetznerServerId: hetznerResponse.id,
        ipv4Address,
        ipv6Address,
        status: 'running',
        serverType,
      };
    } catch (error) {
      // Step 7: On failure, update status to "error" and store reason
      if (error instanceof ProvisioningTimeoutError || error instanceof HetznerApiError) {
        // Already handled inside the specific catch blocks
        // Re-check if we need to update
        const currentRecord = await this.getServerById(serverId);
        if (currentRecord && currentRecord.status !== 'error') {
          const errorMessage = error instanceof Error ? error.message : String(error);
          await this.updateServerError(serverId, this.truncateOutput(errorMessage));
        }
      } else {
        const errorMessage = error instanceof Error ? error.message : String(error);
        await this.updateServerError(serverId, this.truncateOutput(errorMessage));
      }
      throw error;
    }
  }

  /**
   * Stops a server by sending a shutdown action.
   */
  async stopServer(serverId: string): Promise<ServerActionResult> {
    const server = await this.getServerByIdOrThrow(serverId);
    this.acquireLock(serverId, 'stop');

    try {
      // Update status to "stopping"
      await query(
        `UPDATE hetzner_servers SET status = 'stopping', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      // Send shutdown action
      await this.hetznerConnector.powerAction(server.hetzner_server_id!, 'shutdown');

      this.releaseLock(serverId);

      return {
        serverId,
        status: 'stopping',
        action: 'stop',
      };
    } catch (error) {
      this.releaseLock(serverId);
      const errorMessage = error instanceof Error ? error.message : String(error);
      await this.updateServerError(serverId, this.truncateOutput(errorMessage));
      throw error;
    }
  }

  /**
   * Starts a server by sending a poweron action.
   * Polls until the server is running.
   */
  async startServer(serverId: string): Promise<ServerActionResult> {
    const server = await this.getServerByIdOrThrow(serverId);
    this.acquireLock(serverId, 'start');

    try {
      // Update status to "initializing"
      await query(
        `UPDATE hetzner_servers SET status = 'initializing', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      // Send poweron action
      await this.hetznerConnector.powerAction(server.hetzner_server_id!, 'poweron');

      // Poll until running
      await this.pollUntilRunning(server.hetzner_server_id!, serverId);

      // Update status to "running"
      await query(
        `UPDATE hetzner_servers SET status = 'running', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      this.releaseLock(serverId);

      return {
        serverId,
        status: 'running',
        action: 'start',
      };
    } catch (error) {
      this.releaseLock(serverId);
      const errorMessage = error instanceof Error ? error.message : String(error);
      await this.updateServerError(serverId, this.truncateOutput(errorMessage));
      throw error;
    }
  }

  /**
   * Deletes a server: removes app_instance records, deletes via Hetzner API,
   * and removes the Server_Record.
   */
  async deleteServer(serverId: string): Promise<ServerActionResult> {
    const server = await this.getServerByIdOrThrow(serverId);
    this.acquireLock(serverId, 'delete');

    try {
      // Update status to "deleting"
      await query(
        `UPDATE hetzner_servers SET status = 'deleting', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      // Remove associated app_instance records
      await query(
        `DELETE FROM app_instances WHERE workspace_id = $1`,
        [server.workspace_id],
      );

      // Delete via Hetzner API
      if (server.hetzner_server_id) {
        await this.hetznerConnector.deleteServer(server.hetzner_server_id);
      }

      // Remove Server_Record
      await query(
        `DELETE FROM hetzner_servers WHERE id = $1`,
        [serverId],
      );

      this.releaseLock(serverId);

      return {
        serverId,
        status: 'deleting',
        action: 'delete',
      };
    } catch (error) {
      this.releaseLock(serverId);
      const errorMessage = error instanceof Error ? error.message : String(error);
      await this.updateServerError(serverId, this.truncateOutput(errorMessage));
      throw error;
    }
  }

  /**
   * Retries provisioning for a server that previously failed.
   * Max 3 retry attempts per server.
   */
  async retryProvision(serverId: string): Promise<ProvisionServerResult> {
    const server = await this.getServerByIdOrThrow(serverId);

    if (server.retry_count >= MAX_RETRY_ATTEMPTS) {
      throw new ConflictError('Maximum retry attempts reached', {
        serverId,
        retryCount: server.retry_count,
        maxRetries: MAX_RETRY_ATTEMPTS,
      });
    }

    // Increment retry count and reset status
    await query(
      `UPDATE hetzner_servers
       SET retry_count = retry_count + 1, status = 'provisioning', error_output = NULL, updated_at = NOW()
       WHERE id = $1`,
      [serverId],
    );

    // Delete the old record and re-provision
    await query(`DELETE FROM hetzner_servers WHERE id = $1`, [serverId]);

    // Re-provision with incremented retry_count tracked
    const result = await this.provisionServerWithRetryCount(
      server.workspace_id,
      server.server_type,
      server.retry_count + 1,
    );

    return result;
  }

  /**
   * Gets a server record by workspace ID.
   */
  async getServerByWorkspace(workspaceId: string): Promise<ServerRecord | null> {
    const result = await query(
      `SELECT id, workspace_id, hetzner_server_id, server_name, ipv4_address, ipv6_address,
              server_type, status, location, error_output, retry_count, created_at, updated_at
       FROM hetzner_servers WHERE workspace_id = $1`,
      [workspaceId],
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0] as ServerRecord;
  }

  // --- Private helpers ---

  /**
   * Provisions a server with a specified retry count (used by retryProvision).
   */
  private async provisionServerWithRetryCount(
    workspaceId: string,
    serverType: string,
    retryCount: number,
  ): Promise<ProvisionServerResult> {
    const workspaceResult = await query(
      'SELECT slug FROM workspaces WHERE id = $1',
      [workspaceId],
    );

    if (workspaceResult.rows.length === 0) {
      throw new NotFoundError('Workspace not found', { workspaceId });
    }

    const workspaceSlug = workspaceResult.rows[0].slug;
    const serverName = `${workspaceSlug}-server`;

    // Insert new Server_Record with retry count
    const insertResult = await query(
      `INSERT INTO hetzner_servers (workspace_id, server_name, server_type, status, location, retry_count)
       VALUES ($1, $2, $3, 'provisioning', $4, $5)
       RETURNING id`,
      [workspaceId, serverName, serverType, env.HETZNER_DEFAULT_LOCATION, retryCount],
    );

    const serverId = insertResult.rows[0].id;

    try {
      const createParams: HetznerServerCreateParams = {
        name: serverName,
        server_type: serverType,
        image: env.HETZNER_DEFAULT_IMAGE,
        location: env.HETZNER_DEFAULT_LOCATION,
        ssh_keys: [env.HETZNER_SSH_KEY_NAME],
      };

      const hetznerResponse = await this.hetznerConnector.createServer(createParams);

      const ipv4Address = hetznerResponse.public_net.ipv4.ip;
      const ipv6Address = hetznerResponse.public_net.ipv6.ip;

      await query(
        `UPDATE hetzner_servers
         SET hetzner_server_id = $1, ipv4_address = $2, ipv6_address = $3, status = 'initializing', updated_at = NOW()
         WHERE id = $4`,
        [hetznerResponse.id, ipv4Address, ipv6Address, serverId],
      );

      await this.pollUntilRunning(hetznerResponse.id, serverId);

      const bootstrapResult = await this.bootstrapService.bootstrapServer(
        ipv4Address,
        env.HETZNER_SSH_KEY_NAME,
      );

      if (!bootstrapResult.success) {
        const errorOutput = this.truncateOutput(bootstrapResult.error || bootstrapResult.output || 'Bootstrap failed');
        await this.updateServerError(serverId, errorOutput);
        throw new HetznerApiError('Bootstrap failed', { serverId, error: errorOutput });
      }

      await query(
        `UPDATE hetzner_servers SET status = 'running', updated_at = NOW() WHERE id = $1`,
        [serverId],
      );

      return {
        serverId,
        hetznerServerId: hetznerResponse.id,
        ipv4Address,
        ipv6Address,
        status: 'running',
        serverType,
      };
    } catch (error) {
      const currentRecord = await this.getServerById(serverId);
      if (currentRecord && currentRecord.status !== 'error') {
        const errorMessage = error instanceof Error ? error.message : String(error);
        await this.updateServerError(serverId, this.truncateOutput(errorMessage));
      }
      throw error;
    }
  }

  /**
   * Polls Hetzner API every 10s until server status is "running" or 5min timeout.
   */
  private async pollUntilRunning(hetznerServerId: number, serverId: string): Promise<void> {
    const startTime = Date.now();

    while (Date.now() - startTime < POLL_MAX_DURATION_MS) {
      await this.sleep(POLL_INTERVAL_MS);

      const serverDetails = await this.hetznerConnector.getServer(hetznerServerId);

      if (serverDetails.status === 'running') {
        return;
      }

      // Update the updated_at timestamp to show progress
      await query(
        `UPDATE hetzner_servers SET updated_at = NOW() WHERE id = $1`,
        [serverId],
      );
    }

    // Timeout reached
    await this.updateServerError(serverId, 'Server did not reach running status within 5 minutes');
    throw new ProvisioningTimeoutError(
      'Server did not reach running status within 5 minutes',
      { serverId, hetznerServerId },
    );
  }

  /**
   * Acquires an in-memory action lock for a server.
   * If a lock exists and hasn't timed out, rejects with ConflictError.
   * If a lock exists but has timed out (>5 min), overrides it.
   */
  private acquireLock(serverId: string, action: string): void {
    const existingLock = this.actionLocks.get(serverId);

    if (existingLock) {
      const elapsed = Date.now() - existingLock.startedAt.getTime();
      if (elapsed < ACTION_LOCK_TIMEOUT_MS) {
        throw new ConflictError(
          `Server ${serverId} has an in-progress action: ${existingLock.action}`,
          { serverId, currentAction: existingLock.action, requestedAction: action },
        );
      }
      // Lock has timed out, allow override
    }

    this.actionLocks.set(serverId, { action, startedAt: new Date() });
  }

  /**
   * Releases an action lock for a server.
   */
  private releaseLock(serverId: string): void {
    this.actionLocks.delete(serverId);
  }

  /**
   * Updates a server record to error status with the given error output.
   */
  private async updateServerError(serverId: string, errorOutput: string): Promise<void> {
    await query(
      `UPDATE hetzner_servers SET status = 'error', error_output = $1, updated_at = NOW() WHERE id = $2`,
      [errorOutput, serverId],
    );
  }

  /**
   * Gets a server record by ID.
   */
  private async getServerById(serverId: string): Promise<ServerRecord | null> {
    const result = await query(
      `SELECT id, workspace_id, hetzner_server_id, server_name, ipv4_address, ipv6_address,
              server_type, status, location, error_output, retry_count, created_at, updated_at
       FROM hetzner_servers WHERE id = $1`,
      [serverId],
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0] as ServerRecord;
  }

  /**
   * Gets a server record by ID, throwing NotFoundError if not found.
   */
  private async getServerByIdOrThrow(serverId: string): Promise<ServerRecord> {
    const server = await this.getServerById(serverId);
    if (!server) {
      throw new NotFoundError('Server not found', { serverId });
    }
    return server;
  }

  /**
   * Truncates output to MAX_ERROR_OUTPUT_LENGTH characters.
   */
  private truncateOutput(output: string): string {
    if (output.length <= MAX_ERROR_OUTPUT_LENGTH) {
      return output;
    }
    return output.substring(0, MAX_ERROR_OUTPUT_LENGTH);
  }

  /**
   * Sleep utility for polling intervals.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
