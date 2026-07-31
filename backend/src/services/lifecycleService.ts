import { query } from '../config/database';
import { env } from '../config/env';
import { NotFoundError, OrchestratorError } from '../utils/errors';
import { scaleService, getServiceStatus, getServiceLogs } from './orchestratorService';
import { release } from './memoryService';
import Docker from 'dockerode';

/**
 * App Lifecycle Service
 *
 * Manages stop, restart, and status operations for deployed App_Instances.
 *
 * Key behaviors:
 * - Stop: scale to 0 replicas, update status to "stopped", release memory budget
 * - Restart (running): restart service, retain "running" status
 * - Restart (stopped): scale to 1 replica, update status to "running"
 * - Status: query orchestrator for live state and memory usage
 * - On orchestrator failure: preserve previous state, return error
 */

export interface AppInstanceRow {
  id: string;
  workspace_id: string;
  app_name: string;
  status: string;
  swarm_service_id: string | null;
  subdomain_url: string | null;
  memory_limit_mb: number;
}

export interface AppStatusResult {
  id: string;
  app_name: string;
  status: 'running' | 'stopped' | 'error';
  memory_usage_mb: number;
  subdomain_url: string | null;
}

export interface LifecycleResult {
  id: string;
  app_name: string;
  status: string;
  message: string;
}

/**
 * Fetches an app instance by ID and workspace, verifying it exists.
 * Throws NotFoundError if the instance doesn't exist in the given workspace.
 */
async function getAppInstance(instanceId: string, workspaceId: string): Promise<AppInstanceRow> {
  const result = await query(
    `SELECT id, workspace_id, app_name, status, swarm_service_id, subdomain_url, memory_limit_mb
     FROM app_instances
     WHERE id = $1 AND workspace_id = $2`,
    [instanceId, workspaceId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('App instance not found', { instanceId, workspaceId });
  }

  return result.rows[0] as AppInstanceRow;
}

/**
 * Stops a running app instance.
 * Dev mode: stops the Docker container directly.
 * Production: scales Swarm service to 0 replicas.
 */
export async function stopApp(workspaceId: string, instanceId: string): Promise<LifecycleResult> {
  const instance = await getAppInstance(instanceId, workspaceId);

  if (instance.status === 'stopped') {
    return {
      id: instance.id,
      app_name: instance.app_name,
      status: 'stopped',
      message: 'App instance is already stopped',
    };
  }

  if (!instance.swarm_service_id) {
    // SSH-deployed app: stop container on the remote Hetzner server
    const { env: appEnv } = await import('../config/env');
    const { defaultSshExecutor } = await import('./bootstrapService');
    const { query: dbQuery } = await import('../config/database');

    const serverResult = await dbQuery(
      'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
      [workspaceId],
    );
    if (serverResult.rows.length === 0 || !serverResult.rows[0].ipv4_address) {
      throw new OrchestratorError('No server linked to this workspace');
    }
    const serverIp = serverResult.rows[0].ipv4_address;
    const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [workspaceId]);
    const slug = wsResult.rows[0]?.slug || '';
    const containerName = `${instance.app_name}-${slug}`;

    try {
      await defaultSshExecutor(
        serverIp,
        appEnv.HETZNER_SSH_KEY_NAME,
        `docker stop ${containerName}`,
        30000,
      );
    } catch {
      // Container may already be stopped — proceed with DB update
    }

    await query(`UPDATE app_instances SET status = 'stopped', updated_at = NOW() WHERE id = $1`, [instance.id]);
    await release(instance.id);
    return { id: instance.id, app_name: instance.app_name, status: 'stopped', message: 'App instance stopped successfully' };
  }

  try {
    if (env.NODE_ENV === 'development') {
      // Dev mode: stop the container directly
      const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
      const container = docker.getContainer(instance.swarm_service_id);
      await container.stop();
    } else {
      await scaleService(instance.swarm_service_id, 0);
    }
  } catch (error) {
    // If the container doesn't exist (already removed), just update DB status
    if ((error as { statusCode?: number }).statusCode === 404) {
      // Container is gone — mark as stopped in DB and return
    } else {
      if (error instanceof OrchestratorError) throw error;
      throw new OrchestratorError(error instanceof Error ? error.message : 'Failed to stop app');
    }
  }

  await query(`UPDATE app_instances SET status = 'stopped', updated_at = NOW() WHERE id = $1`, [instance.id]);
  await release(instance.id);

  return { id: instance.id, app_name: instance.app_name, status: 'stopped', message: 'App instance stopped successfully' };
}

/**
 * Restarts an app instance.
 * Dev mode: starts/restarts the Docker container directly.
 * SSH-deployed (no swarm_service_id): re-runs the container on the remote server.
 * Production: scales Swarm service replicas.
 */
export async function restartApp(workspaceId: string, instanceId: string): Promise<LifecycleResult> {
  const instance = await getAppInstance(instanceId, workspaceId);

  if (!instance.swarm_service_id) {
    // SSH-deployed app: restart container on the remote Hetzner server
    const { env: appEnv } = await import('../config/env');
    const { defaultSshExecutor } = await import('./bootstrapService');
    const { query: dbQuery } = await import('../config/database');

    const serverResult = await dbQuery(
      'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
      [workspaceId],
    );
    if (serverResult.rows.length === 0 || !serverResult.rows[0].ipv4_address) {
      throw new OrchestratorError('No server linked to this workspace');
    }
    const serverIp = serverResult.rows[0].ipv4_address;
    const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [workspaceId]);
    const slug = wsResult.rows[0]?.slug || '';
    const containerName = `${instance.app_name}-${slug}`;

    try {
      await defaultSshExecutor(
        serverIp,
        appEnv.HETZNER_SSH_KEY_NAME,
        `docker start ${containerName} 2>/dev/null || docker restart ${containerName}`,
        30000,
      );
    } catch (err) {
      // Container may not exist at all — attempt a fresh pull + run
      try {
        const { query: dbQuery2 } = await import('../config/database');
        const catalogResult = await dbQuery2(
          'SELECT docker_image, image_tag, memory_mb, required_ports, default_env FROM app_catalog WHERE app_name = $1',
          [instance.app_name],
        );
        if (catalogResult.rows.length > 0) {
          const cat = catalogResult.rows[0];
          const image = `${cat.docker_image}:${cat.image_tag}`;
          const port = (cat.required_ports && typeof cat.required_ports === 'object' && typeof cat.required_ports.http === 'number')
            ? cat.required_ports.http : 3000;
          const domain = appEnv.DOMAIN || '';
          const subdomain = `${instance.app_name}.${slug}`;
          const routerName = `${instance.app_name}-${slug}`;
          const traefikLabels = domain
            ? `--label traefik.enable=true --label 'traefik.http.routers.${routerName}.rule=Host(\`${subdomain}.${domain}\`)' --label traefik.http.routers.${routerName}.entrypoints=websecure --label traefik.http.routers.${routerName}.tls.certresolver=letsencrypt --label traefik.http.services.${routerName}.loadbalancer.server.port=${port}`
            : '';
          const networkFlag = domain ? '--network web' : `-p ${port}:${port}`;
          const envFlags = cat.default_env
            ? Object.entries(cat.default_env as Record<string, string>).map(([k, v]) => `-e ${k}='${String(v).replace(/'/g, "'\\''")}'`).join(' ')
            : '';
          const cmd = `docker rm -f ${containerName} >/dev/null 2>&1 || true; docker run -d --restart unless-stopped --name ${containerName} ${networkFlag} --memory=${cat.memory_mb}m ${envFlags} ${traefikLabels} ${image}`;
          await defaultSshExecutor(serverIp, appEnv.HETZNER_SSH_KEY_NAME, cmd, 120000);
        } else {
          throw new OrchestratorError(`App "${instance.app_name}" no longer exists in catalog`);
        }
      } catch (redeployErr) {
        throw new OrchestratorError(
          `Failed to restart container "${containerName}": ${redeployErr instanceof Error ? redeployErr.message : 'SSH error'}`,
        );
      }
    }

    await query(`UPDATE app_instances SET status = 'running', updated_at = NOW() WHERE id = $1`, [instance.id]);
    return { id: instance.id, app_name: instance.app_name, status: 'running', message: 'App instance restarted successfully' };
  }

  try {
    if (env.NODE_ENV === 'development') {
      const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
      const container = docker.getContainer(instance.swarm_service_id);
      if (instance.status === 'stopped') {
        await container.start();
      } else {
        await container.restart();
      }
    } else {
      if (instance.status === 'stopped') {
        await scaleService(instance.swarm_service_id, 1);
      } else {
        await scaleService(instance.swarm_service_id, 0);
        await scaleService(instance.swarm_service_id, 1);
      }
    }
  } catch (error) {
    if (error instanceof OrchestratorError) throw error;
    throw new OrchestratorError(error instanceof Error ? error.message : 'Failed to restart app');
  }

  await query(`UPDATE app_instances SET status = 'running', updated_at = NOW() WHERE id = $1`, [instance.id]);

  return { id: instance.id, app_name: instance.app_name, status: 'running', message: 'App instance restarted successfully' };
}

/**
 * Gets the current status of an app instance.
 * Dev mode: inspects the Docker container directly.
 * Production: queries Swarm service status.
 */
export async function getStatus(workspaceId: string, instanceId: string): Promise<AppStatusResult> {
  const instance = await getAppInstance(instanceId, workspaceId);

  if (!instance.swarm_service_id) {
    // SSH-deployed app: check live container state on the remote server
    try {
      const { env: appEnv } = await import('../config/env');
      const { defaultSshExecutor } = await import('./bootstrapService');
      const { query: dbQuery } = await import('../config/database');

      const serverResult = await dbQuery(
        'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
        [workspaceId],
      );
      if (serverResult.rows.length > 0 && serverResult.rows[0].ipv4_address) {
        const serverIp = serverResult.rows[0].ipv4_address;
        const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [workspaceId]);
        const slug = wsResult.rows[0]?.slug || '';
        const containerName = `${instance.app_name}-${slug}`;
        const output = await defaultSshExecutor(
          serverIp,
          appEnv.HETZNER_SSH_KEY_NAME,
          `docker inspect ${containerName} --format '{{.State.Status}}' 2>/dev/null || echo missing`,
          15000,
        );
        const state = (output.stdout || '').trim();
        const liveStatus: 'running' | 'stopped' | 'error' =
          state === 'running' ? 'running' : state === 'exited' || state === 'created' ? 'stopped' : 'stopped';
        return {
          id: instance.id,
          app_name: instance.app_name,
          status: liveStatus,
          memory_usage_mb: 0,
          subdomain_url: instance.subdomain_url,
        };
      }
    } catch {
      // Fall through to cached DB status
    }
    return {
      id: instance.id,
      app_name: instance.app_name,
      status: instance.status as 'running' | 'stopped' | 'error',
      memory_usage_mb: 0,
      subdomain_url: instance.subdomain_url,
    };
  }

  try {
    if (env.NODE_ENV === 'development') {
      const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
      const container = docker.getContainer(instance.swarm_service_id);
      const info = await container.inspect();
      const isRunning = info.State.Running;
      let memoryUsageMb = 0;
      if (isRunning) {
        try {
          const stats = await container.stats({ stream: false });
          memoryUsageMb = Math.round((stats.memory_stats?.usage || 0) / (1024 * 1024));
        } catch { /* skip */ }
      }
      return {
        id: instance.id,
        app_name: instance.app_name,
        status: isRunning ? 'running' : 'stopped',
        memory_usage_mb: memoryUsageMb,
        subdomain_url: instance.subdomain_url,
      };
    }

    const serviceStatus = await getServiceStatus(instance.swarm_service_id);
    return {
      id: instance.id,
      app_name: instance.app_name,
      status: serviceStatus.state,
      memory_usage_mb: serviceStatus.memoryUsageMb,
      subdomain_url: instance.subdomain_url,
    };
  } catch (error) {
    // Container/service not found — report as stopped
    if ((error as { statusCode?: number }).statusCode === 404) {
      return {
        id: instance.id,
        app_name: instance.app_name,
        status: 'stopped',
        memory_usage_mb: 0,
        subdomain_url: instance.subdomain_url,
      };
    }
    if (error instanceof OrchestratorError) throw error;
    throw new OrchestratorError(error instanceof Error ? error.message : 'Failed to get app status');
  }
}
