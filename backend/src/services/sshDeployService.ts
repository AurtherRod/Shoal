/**
 * SSHDeployService - Deploys applications to user Hetzner servers via SSH + Docker commands.
 *
 * Handles:
 * - Verifying server status is "running" before deployment
 * - Checking for duplicate deployments (same app already running)
 * - SSH connection with 30s timeout, Docker commands within 120s total
 * - Creating app_instance record on success
 * - Cleaning up partial resources on failure
 */

import { query } from '../config/database';
import { env } from '../config/env';
import { ServerRecord } from '../types/server';
import {
  ConflictError,
  NotFoundError,
  DeploymentTimeoutError,
  DeploymentFailedError,
  ValidationError,
} from '../utils/errors';
import { SshExecutor, defaultSshExecutor } from './bootstrapService';
import { createDnsRecord } from './cloudflareService';

/**
 * Sanitizes a string for safe use in shell commands.
 * Only allows alphanumeric, hyphens, underscores, dots, colons, and forward slashes.
 */
function sanitizeForShell(input: string): string {
  return input.replace(/[^a-zA-Z0-9\-_\.:/]/g, '');
}

// --- Constants ---

const SSH_CONNECT_TIMEOUT_MS = 30_000; // 30 seconds for SSH connection
const DEPLOY_TOTAL_TIMEOUT_MS = 120_000; // 120 seconds total deployment time

// --- Interfaces ---

export interface DeployResult {
  appInstanceId: string;
  accessLink: string;
  status: string;
  memoryMb: number;
  deployedAt: string;
}

interface AppCatalogEntry {
  app_name: string;
  docker_image: string;
  image_tag: string;
  memory_mb: number;
  required_ports: Record<string, number> | null;
}

// --- Access Link Generation ---

/**
 * Generates an access link for a deployed application.
 *
 * - If domain is configured: https://{appName}.{workspaceSlug}.{domain}
 * - If no domain: http://{serverIpv4}:{applicationPort}
 */
export function generateAccessLink(
  appName: string,
  workspaceSlug: string,
  domain: string | undefined,
  serverIpv4: string,
  applicationPort: number,
): string {
  if (domain) {
    return `https://${appName}.${workspaceSlug}.${domain}`;
  }
  return `http://${serverIpv4}:${applicationPort}`;
}

// --- SSHDeployService Class ---

export class SSHDeployService {
  private readonly sshExecutor: SshExecutor;

  constructor(sshExecutor?: SshExecutor) {
    this.sshExecutor = sshExecutor ?? defaultSshExecutor;
  }

  /**
   * Deploys an application from the catalog onto a user's Hetzner server.
   *
   * Flow:
   * 1. Verify server status is "running"
   * 2. Check for duplicate deployment (app already deployed with status != 'stopped')
   * 3. Get app details from app_catalog
   * 4. SSH into server and run Docker commands (pull + run)
   * 5. On success: insert app_instance record
   * 6. On failure: clean up partial resources
   */
  async deploy(
    workspaceId: string,
    appCatalogId: string,
    serverRecord: ServerRecord,
    domain?: string,
  ): Promise<DeployResult> {
    // Step 1: Verify server status is "running"
    if (serverRecord.status !== 'running') {
      throw new ValidationError(
        `Server must be in "running" state for deployment. Current status: "${serverRecord.status}"`,
        {
          currentStatus: serverRecord.status,
          requiredStatus: 'running',
          serverId: serverRecord.id,
        },
      );
    }

    if (!serverRecord.ipv4_address) {
      throw new ValidationError(
        'Server does not have an IPv4 address assigned',
        { serverId: serverRecord.id },
      );
    }

    // Step 2: Check for duplicate deployment
    const duplicateResult = await query(
      `SELECT id FROM app_instances
       WHERE workspace_id = $1 AND app_name = $2 AND status != 'stopped'`,
      [workspaceId, appCatalogId],
    );

    if (duplicateResult.rows.length > 0) {
      throw new ConflictError(
        `Application "${appCatalogId}" is already deployed in this workspace`,
        { appName: appCatalogId, workspaceId, existingInstanceId: duplicateResult.rows[0].id },
      );
    }

    // Step 3: Get app details from app_catalog
    const catalogResult = await query(
      `SELECT app_name, docker_image, image_tag, memory_mb, required_ports
       FROM app_catalog WHERE app_name = $1`,
      [appCatalogId],
    );

    if (catalogResult.rows.length === 0) {
      throw new NotFoundError(`Application "${appCatalogId}" not found in catalog`, {
        appName: appCatalogId,
      });
    }

    const app: AppCatalogEntry = catalogResult.rows[0];

    // Determine application port
    const applicationPort = this.getApplicationPort(app);

    // Get workspace slug for naming
    const workspaceResult = await query(
      'SELECT slug FROM workspaces WHERE id = $1',
      [workspaceId],
    );

    if (workspaceResult.rows.length === 0) {
      throw new NotFoundError('Workspace not found', { workspaceId });
    }

    const workspaceSlug = workspaceResult.rows[0].slug;

    // Generate the access link
    const resolvedDomain = domain || env.DOMAIN || undefined;
    const accessLink = generateAccessLink(
      app.app_name,
      workspaceSlug,
      resolvedDomain,
      serverRecord.ipv4_address,
      applicationPort,
    );

    // Construct container name (sanitized for safe shell use)
    const containerName = sanitizeForShell(`${app.app_name}-${workspaceSlug}`);
    const dockerImage = sanitizeForShell(`${app.docker_image}:${app.image_tag}`);
    const volumePath = `/opt/shoal/apps/${workspaceId}/${app.app_name}`;

    // Track partial resource creation for cleanup
    let appInstanceId: string | null = null;
    let containerCreated = false;

    const startTime = Date.now();

    try {
      // Step 4: SSH into server and run Docker commands

      // 4a. Pull the Docker image
      const pullCommand = `docker pull ${dockerImage}`;
      const pullTimeoutMs = Math.min(
        SSH_CONNECT_TIMEOUT_MS + 60_000, // Allow up to 90s for pull
        DEPLOY_TOTAL_TIMEOUT_MS - (Date.now() - startTime),
      );

      if (pullTimeoutMs <= 0) {
        throw new DeploymentTimeoutError(
          'Deployment timed out before Docker pull could begin',
          { appName: app.app_name, workspaceId },
        );
      }

      await this.sshExecutor(
        serverRecord.ipv4_address,
        env.HETZNER_SSH_KEY_NAME,
        pullCommand,
        pullTimeoutMs,
      );

      // Check remaining time
      const elapsedAfterPull = Date.now() - startTime;
      if (elapsedAfterPull >= DEPLOY_TOTAL_TIMEOUT_MS) {
        throw new DeploymentTimeoutError(
          'Deployment timed out after Docker pull',
          { appName: app.app_name, workspaceId },
        );
      }

      // 4b. Run the Docker container with Traefik labels for automatic HTTPS routing
      const subdomain = `${app.app_name}.${workspaceSlug}`;
      const routerName = `${app.app_name}-${workspaceSlug}`; // Traefik router identifier (no dots)
      const traefikLabels = env.DOMAIN
        ? [
            `--label traefik.enable=true`,
            `--label 'traefik.http.routers.${routerName}.rule=Host(\`${subdomain}.${env.DOMAIN}\`)'`,
            `--label traefik.http.routers.${routerName}.entrypoints=websecure`,
            `--label traefik.http.routers.${routerName}.tls.certresolver=letsencrypt`,
            `--label traefik.http.services.${routerName}.loadbalancer.server.port=${applicationPort}`,
          ].join(' ')
        : '';

      // Use --network web when domain is configured (Traefik routing), otherwise port binding
      const networkFlag = env.DOMAIN ? '--network web' : `-p ${applicationPort}:${applicationPort}`;
      const runCommand = `docker run -d --name ${containerName} ${networkFlag} --memory=${app.memory_mb}m ${traefikLabels} ${dockerImage}`;
      const runTimeoutMs = DEPLOY_TOTAL_TIMEOUT_MS - (Date.now() - startTime);

      if (runTimeoutMs <= 0) {
        throw new DeploymentTimeoutError(
          'Deployment timed out before Docker run could begin',
          { appName: app.app_name, workspaceId },
        );
      }

      await this.sshExecutor(
        serverRecord.ipv4_address,
        env.HETZNER_SSH_KEY_NAME,
        runCommand,
        runTimeoutMs,
      );

      containerCreated = true;

      // Check total timeout
      const elapsedAfterRun = Date.now() - startTime;
      if (elapsedAfterRun >= DEPLOY_TOTAL_TIMEOUT_MS) {
        throw new DeploymentTimeoutError(
          'Deployment timed out after Docker run',
          { appName: app.app_name, workspaceId },
        );
      }

      // Step 5: Insert app_instance record on success
      const insertResult = await query(
        `INSERT INTO app_instances (workspace_id, app_name, status, subdomain_url, memory_limit_mb, volume_path, deployed_at, updated_at)
         VALUES ($1, $2, 'running', $3, $4, $5, NOW(), NOW())
         RETURNING id, deployed_at`,
        [workspaceId, app.app_name, accessLink, app.memory_mb, volumePath],
      );

      appInstanceId = insertResult.rows[0].id;
      const deployedAt = insertResult.rows[0].deployed_at;

      // Step 6: DNS is handled by wildcard record created during provisioning
      // (*.workspace-slug.domain → server IP)

      return {
        appInstanceId: appInstanceId!,
        accessLink,
        status: 'running',
        memoryMb: app.memory_mb,
        deployedAt: deployedAt instanceof Date ? deployedAt.toISOString() : String(deployedAt),
      };
    } catch (error) {
      // Step 6: Clean up partial resources on failure
      await this.cleanup(
        serverRecord.ipv4_address,
        containerName,
        containerCreated,
        appInstanceId,
      );

      // Re-throw with appropriate error type
      if (error instanceof DeploymentTimeoutError || error instanceof ConflictError) {
        throw error;
      }

      if (error instanceof Error) {
        throw new DeploymentFailedError(
          `Deployment of "${app.app_name}" failed: ${error.message}`,
          { appName: app.app_name, workspaceId, originalError: error.message },
        );
      }

      throw new DeploymentFailedError(
        `Deployment of "${app.app_name}" failed`,
        { appName: app.app_name, workspaceId },
      );
    }
  }

  /**
   * Cleans up partial resources created during a failed deployment.
   * Removes the Docker container if created and deletes the app_instance record if inserted.
   */
  private async cleanup(
    ipv4Address: string,
    containerName: string,
    containerCreated: boolean,
    appInstanceId: string | null,
  ): Promise<void> {
    // Remove Docker container if it was created
    if (containerCreated) {
      try {
        const removeCommand = `docker rm -f ${containerName}`;
        await this.sshExecutor(
          ipv4Address,
          env.HETZNER_SSH_KEY_NAME,
          removeCommand,
          SSH_CONNECT_TIMEOUT_MS,
        );
      } catch (cleanupErr) {
        console.error(`[SSHDeployService] Failed to remove container "${containerName}":`, cleanupErr);
      }
    }

    // Delete app_instance record if it was inserted
    if (appInstanceId) {
      try {
        await query('DELETE FROM app_instances WHERE id = $1', [appInstanceId]);
      } catch (cleanupErr) {
        console.error(`[SSHDeployService] Failed to delete app_instance "${appInstanceId}":`, cleanupErr);
      }
    }
  }

  /**
   * Determines the application port from the catalog entry's required_ports.
   * Defaults to 3000 if not specified.
   */
  private getApplicationPort(app: AppCatalogEntry): number {
    if (app.required_ports && typeof app.required_ports === 'object') {
      const httpPort = (app.required_ports as Record<string, number>).http;
      if (typeof httpPort === 'number' && httpPort >= 1024 && httpPort <= 65535) {
        return httpPort;
      }
    }
    return 3000;
  }
}
