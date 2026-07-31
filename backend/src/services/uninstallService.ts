import { exec } from 'child_process';
import { promisify } from 'util';
import { query as dbQuery } from '../config/database';
import { removeService } from './orchestratorService';
import { dropAppTables } from './databaseService';
import { release } from './memoryService';
import { NotFoundError, AppError } from '../utils/errors';

const execAsync = promisify(exec);

/**
 * Sanitizes a string for safe use in shell commands.
 * Only allows alphanumeric, hyphens, underscores, dots, colons, and forward slashes.
 */
function sanitizeForShell(input: string): string {
  return input.replace(/[^a-zA-Z0-9\-_\.:/]/g, '');
}

/**
 * Uninstall Service
 *
 * Handles full app uninstallation lifecycle:
 * 1. Remove Docker Swarm service (within 30s)
 * 2. Subdomain route removal (automatic via Traefik label-based discovery)
 * 3. Drop app-specific tables from workspace schema
 * 4. Archive persistent volume to encrypted backup before purging
 * 5. Release memory budget
 * 6. Deregister App_Connector from Shoal_Agent
 *
 * On any step failure: mark instance as "removal-pending", return error indicating failed step
 * On success: delete AppInstance record, update available capacity
 */

export interface UninstallResult {
  success: boolean;
  message: string;
  app_id: string;
  app_name: string;
}

const SERVICE_REMOVAL_TIMEOUT_MS = 30_000;

/**
 * Archives a persistent volume to an encrypted backup directory.
 * Path format: /var/lib/shoal/backups/{workspace_id}/{app_name}_{timestamp}.tar.enc
 *
 * In production, this runs tar + openssl commands.
 * The function is extracted so it can be mocked in tests.
 */
export async function archiveVolume(
  volumePath: string,
  workspaceId: string,
  appName: string
): Promise<string> {
  // Skip volume archival in development (volumes don't exist locally)
  if (process.env.NODE_ENV === 'development') {
    return 'skipped-in-dev';
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = `/var/lib/shoal/backups/${workspaceId}`;
  const backupFile = `${backupDir}/${appName}_${timestamp}.tar.enc`;

  // Create backup directory if it doesn't exist
  await execAsync(`mkdir -p ${backupDir}`);

  // Archive and encrypt the volume
  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || 'default-dev-key';
  await execAsync(
    `tar -cf - -C "${volumePath}" . | openssl enc -aes-256-cbc -salt -pbkdf2 -pass pass:${encryptionKey} -out "${backupFile}"`
  );

  // Purge local volume after successful backup
  await execAsync(`rm -rf "${volumePath}"`);

  return backupFile;
}

/**
 * Marks an app instance as "removal-pending" in the database.
 */
async function markRemovalPending(instanceId: string): Promise<void> {
  await dbQuery(
    `UPDATE app_instances SET status = 'removal-pending', updated_at = NOW() WHERE id = $1`,
    [instanceId]
  );
}

/**
 * Uninstalls an app from a workspace.
 *
 * Steps executed in order:
 * 1. Remove Docker Swarm service (within 30s timeout)
 * 2. Subdomain route removal (automatic when service labels removed)
 * 3. Drop app-specific tables from workspace schema
 * 4. Archive persistent volume to encrypted backup, then purge local volume
 * 5. Release memory budget via memoryService
 * 6. Deregister App_Connector from Shoal_Agent
 *
 * On success: delete AppInstance record and return success
 * On failure: mark instance as "removal-pending" and throw error with step info
 */
export async function uninstallApp(
  workspaceId: string,
  appInstanceId: string
): Promise<UninstallResult> {
  // Fetch app instance details
  const instanceResult = await dbQuery(
    `SELECT ai.id, ai.app_name, ai.swarm_service_id, ai.volume_path, ai.status,
            w.db_schema_name
     FROM app_instances ai
     JOIN workspaces w ON w.id = ai.workspace_id
     WHERE ai.id = $1 AND ai.workspace_id = $2`,
    [appInstanceId, workspaceId]
  );

  if (instanceResult.rows.length === 0) {
    throw new NotFoundError('App instance not found');
  }

  const instance = instanceResult.rows[0];
  const { app_name, swarm_service_id, volume_path, db_schema_name } = instance;

  // Check if this is an SSH-deployed app (no swarm_service_id → deployed on Hetzner server)
  if (!swarm_service_id) {
    // SSH-deployed app: remove container on remote server and delete record
    try {
      const { env } = await import('../config/env');
      const { defaultSshExecutor } = await import('./bootstrapService');

      // Get the server IP for this workspace
      const serverResult = await dbQuery(
        'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
        [workspaceId],
      );

      if (serverResult.rows.length > 0 && serverResult.rows[0].ipv4_address) {
        const serverIp = serverResult.rows[0].ipv4_address;
        // Get workspace slug for container name
        const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [workspaceId]);
        const workspaceSlug = wsResult.rows[0]?.slug || 'workspace';
        const containerName = sanitizeForShell(`${app_name}-${workspaceSlug}`);

        // Remove the primary container and any app-specific companion container.
        // Ghost deployments include a MySQL container named `<app>-<workspace>-db`.
        try {
          const removeCommand = [containerName, `${containerName}-db`]
            .map((name) => `docker rm -f ${name} >/dev/null 2>&1 || true`)
            .join('; ');
          await defaultSshExecutor(serverIp, env.HETZNER_SSH_KEY_NAME, removeCommand, 15000);
        } catch {
          // Containers may already be gone — that's fine
        }
      }
    } catch {
      // If SSH fails, still proceed with DB cleanup
    }

    // Delete the app instance record
    await dbQuery('DELETE FROM app_instances WHERE id = $1', [appInstanceId]);

    return {
      success: true,
      message: `App ${app_name} uninstalled successfully`,
      app_id: appInstanceId,
      app_name,
    };
  }
  // Step 1: Remove Docker service/container (within 30s)
  try {
    if (swarm_service_id) {
      if (process.env.NODE_ENV === 'development') {
        // Dev mode: remove the container directly
        const Docker = (await import('dockerode')).default;
        const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock' });
        const container = docker.getContainer(swarm_service_id);
        try { await container.stop(); } catch { /* may already be stopped */ }
        try { await container.remove(); } catch (rmErr: unknown) {
          // If container doesn't exist, that's fine — it's already gone
          if ((rmErr as { statusCode?: number }).statusCode !== 404) throw rmErr;
        }
      } else {
        await Promise.race([
          removeService(swarm_service_id),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Service removal timeout')), SERVICE_REMOVAL_TIMEOUT_MS)
          ),
        ]);
      }
    }
  } catch (error) {
    // If the container/service simply doesn't exist (404), skip this step gracefully
    if ((error as { statusCode?: number }).statusCode === 404) {
      // Container already gone — proceed with cleanup
    } else {
      await markRemovalPending(appInstanceId);
      throw new AppError(
        'ORCHESTRATOR_ERROR',
        `Uninstallation failed at step 1 (service removal): ${(error as Error).message}`,
        { step: 1, stepName: 'service_removal', appInstanceId }
      );
    }
  }

  // Step 2: Subdomain route removal happens automatically when service labels are removed
  // (Traefik label-based discovery — no explicit action needed)

  // Step 3: Drop app-specific tables from workspace schema
  try {
    await dropAppTables(db_schema_name, app_name);
  } catch (error) {
    await markRemovalPending(appInstanceId);
    throw new AppError(
      'DATABASE_ERROR',
      `Uninstallation failed at step 3 (table cleanup): ${(error as Error).message}`,
      { step: 3, stepName: 'table_cleanup', appInstanceId }
    );
  }

  // Step 4: Archive persistent volume to encrypted backup before purging
  try {
    await archiveVolume(volume_path, workspaceId, app_name);
  } catch (error) {
    await markRemovalPending(appInstanceId);
    throw new AppError(
      'ORCHESTRATOR_ERROR',
      `Uninstallation failed at step 4 (volume archival): ${(error as Error).message}`,
      { step: 4, stepName: 'volume_archival', appInstanceId }
    );
  }

  // Step 5: Release memory budget via memoryService
  try {
    await release(appInstanceId);
  } catch (error) {
    await markRemovalPending(appInstanceId);
    throw new AppError(
      'DATABASE_ERROR',
      `Uninstallation failed at step 5 (memory release): ${(error as Error).message}`,
      { step: 5, stepName: 'memory_release', appInstanceId }
    );
  }

  // Step 6: Deregister App_Connector from Shoal_Agent
  try {
    await dbQuery(
      `DELETE FROM app_connectors WHERE app_instance_id = $1`,
      [appInstanceId]
    );
  } catch (error) {
    await markRemovalPending(appInstanceId);
    throw new AppError(
      'DATABASE_ERROR',
      `Uninstallation failed at step 6 (connector deregistration): ${(error as Error).message}`,
      { step: 6, stepName: 'connector_deregistration', appInstanceId }
    );
  }

  // All steps succeeded — delete the AppInstance record
  await dbQuery(
    `DELETE FROM app_instances WHERE id = $1`,
    [appInstanceId]
  );

  return {
    success: true,
    message: `App ${app_name} uninstalled successfully`,
    app_id: appInstanceId,
    app_name,
  };
}
