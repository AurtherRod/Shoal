import { Router, Request, Response, NextFunction } from 'express';
import { deployApp } from '../services/deploymentService';
import { SSHDeployService } from '../services/sshDeployService';
import { stopApp, restartApp, getStatus } from '../services/lifecycleService';
import { uninstallApp } from '../services/uninstallService';
import { logActivity } from '../services/activityLogger';
import { getWorkspaceById } from '../services/workspaceService';
import { ValidationError, NotFoundError } from '../utils/errors';
import { getServiceLogs } from '../services/orchestratorService';
import { query as dbQuery } from '../config/database';
import { env } from '../config/env';
import Docker from 'dockerode';

const router = Router({ mergeParams: true });

// Authentication is applied globally in app.ts before these routes are reached

/**
 * POST /api/workspaces/:wsId/apps
 * Deploy an app from the catalog into a workspace.
 * If the user has a linked Hetzner server, deploys via SSH to that server.
 * Otherwise, falls back to local Docker deployment.
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const { app_name } = req.body;
    if (!app_name) {
      throw new ValidationError('app_name is required', { field: 'app_name' });
    }

    // Check if workspace has a linked Hetzner server
    const serverResult = await dbQuery(
      `SELECT id, workspace_id, hetzner_server_id, server_name, ipv4_address, ipv6_address,
              server_type, status, location, error_output, retry_count, created_at, updated_at
       FROM hetzner_servers WHERE workspace_id = $1`,
      [wsId]
    );

    if (serverResult.rows.length > 0) {
      // Deploy via SSH to the Hetzner server
      const serverRecord = serverResult.rows[0];
      const sshDeployService = new SSHDeployService();
      const result = await sshDeployService.deploy(wsId, app_name, serverRecord);
      logActivity({ userId, workspaceId: wsId, eventType: 'deploy', action: `Deployed ${app_name}`, metadata: { app_name, subdomain_url: result.accessLink } });
      return res.status(201).json({
        id: result.appInstanceId,
        workspace_id: wsId,
        app_name,
        status: result.status,
        subdomain_url: result.accessLink,
        memory_limit_mb: result.memoryMb,
        deployed_at: result.deployedAt,
      });
    }

    // No server attached — reject deployment
    throw new ValidationError(
      'No server is provisioned for this workspace. Please contact your administrator at contact@shoalai.cloud',
      { workspaceId: wsId },
    );
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/apps
 * List all app instances in a workspace.
 * If workspace has a Hetzner server, checks live container status via SSH.
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const result = await dbQuery(
      `SELECT id, workspace_id, app_name, status, subdomain_url, memory_limit_mb, deployed_at, updated_at
       FROM app_instances WHERE workspace_id = $1 ORDER BY deployed_at DESC`,
      [wsId]
    );

    const apps = result.rows;

    // If workspace has a Hetzner server, sync live container statuses
    if (apps.length > 0) {
      const serverResult = await dbQuery(
        'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
        [wsId],
      );

      if (serverResult.rows.length > 0 && serverResult.rows[0].ipv4_address) {
        const serverIp = serverResult.rows[0].ipv4_address;
        try {
          const { defaultSshExecutor } = await import('../services/bootstrapService');
          // Get running container names from the server
          const output = await defaultSshExecutor(
            serverIp,
            env.HETZNER_SSH_KEY_NAME,
            'docker ps --format "{{.Names}}" 2>/dev/null',
            10000,
          );
          const runningContainers = new Set(
            (typeof output === 'string' ? output : (output as { stdout?: string })?.stdout || '')
              .split('\n')
              .map((n: string) => n.trim())
              .filter(Boolean),
          );

          // Get workspace slug for container name matching
          const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [wsId]);
          const slug = wsResult.rows[0]?.slug || '';

          // Update statuses based on live data
          for (const app of apps) {
            const containerName = `${app.app_name}-${slug}`;
            const isRunning = runningContainers.has(containerName);

            if (app.status === 'running' && !isRunning) {
              app.status = 'stopped';
              await dbQuery(
                "UPDATE app_instances SET status = 'stopped', updated_at = NOW() WHERE id = $1",
                [app.id],
              );
            } else if (app.status === 'stopped' && isRunning) {
              app.status = 'running';
              await dbQuery(
                "UPDATE app_instances SET status = 'running', updated_at = NOW() WHERE id = $1",
                [app.id],
              );
            }
          }
        } catch {
          // If SSH fails, just return DB statuses (best-effort sync)
        }
      }
    }

    res.status(200).json(apps);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/apps/:appId
 * Get the current status of an app instance.
 * Queries the orchestrator for live state and memory usage.
 */
router.get('/:appId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }
    if (!appId) {
      throw new ValidationError('App ID is required', { field: 'appId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const result = await getStatus(wsId, appId);

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/workspaces/:wsId/apps/:appId/stop
 * Stop a running app instance.
 * Scales the Docker Swarm service to 0 replicas.
 */
router.post('/:appId/stop', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }
    if (!appId) {
      throw new ValidationError('App ID is required', { field: 'appId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const result = await stopApp(wsId, appId);

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/workspaces/:wsId/apps/:appId/restart
 * Restart an app instance.
 * If running: restarts the service. If stopped: scales to 1 replica.
 */
router.post('/:appId/restart', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }
    if (!appId) {
      throw new ValidationError('App ID is required', { field: 'appId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const result = await restartApp(wsId, appId);

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/apps/:appId/logs
 * Fetch stdout/stderr logs for a deployed app instance.
 * Truncated to most recent 200 lines or 50KB (whichever is smaller).
 * Requires authentication and workspace ownership.
 */
router.get('/:appId/logs', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }
    if (!appId) {
      throw new ValidationError('App ID is required', { field: 'appId' });
    }

    // Verify workspace ownership (throws NotFoundError or ForbiddenError)
    await getWorkspaceById(wsId, userId);

    // Query app instance by id AND workspace_id to prevent cross-workspace data leakage
    const result = await dbQuery(
      'SELECT id, swarm_service_id, status FROM app_instances WHERE id = $1 AND workspace_id = $2',
      [appId, wsId]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('App instance not found');
    }

    const appInstance = result.rows[0];

    // For SSH-deployed apps (no swarm_service_id), fetch logs via SSH
    if (!appInstance.swarm_service_id) {
      const serverResult = await dbQuery(
        'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
        [wsId],
      );

      if (serverResult.rows.length > 0 && serverResult.rows[0].ipv4_address) {
        const serverIp = serverResult.rows[0].ipv4_address;
        const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [wsId]);
        const slug = wsResult.rows[0]?.slug || '';
        const appName = (await dbQuery('SELECT app_name FROM app_instances WHERE id = $1', [appId])).rows[0]?.app_name || '';
        const containerName = `${appName}-${slug}`;

        try {
          const { defaultSshExecutor } = await import('../services/bootstrapService');
          const output = await defaultSshExecutor(
            serverIp,
            env.HETZNER_SSH_KEY_NAME,
            `docker logs --tail 200 ${containerName} 2>&1`,
            15000,
          );
          const logStr = typeof output === 'string' ? output : (output as { stdout?: string })?.stdout || '';
          res.json({ app_id: appInstance.id, stdout: logStr, stderr: '' });
          return;
        } catch (sshErr: unknown) {
          const errOutput = (sshErr && typeof sshErr === 'object' && 'stdout' in sshErr)
            ? String((sshErr as { stdout?: string }).stdout || '').trim()
            : '';
          const message = errOutput.includes('No such container')
            ? 'Container is not running. Try restarting the app.'
            : `Unable to fetch logs: ${errOutput || 'SSH connection failed'}`;
          res.json({ app_id: appInstance.id, stdout: '', stderr: message });
          return;
        }
      }

      res.json({ app_id: appInstance.id, stdout: '', stderr: 'No server linked.' });
      return;
    }

    // Fetch logs
    let logs: { stdout: string; stderr: string };
    if (env.NODE_ENV === 'development') {
      // Dev mode: fetch logs from Docker container directly
      try {
        const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
        const container = docker.getContainer(appInstance.swarm_service_id);
        const logBuffer = await container.logs({ stdout: true, stderr: true, tail: 200, follow: false });
        const logStr = logBuffer.toString('utf-8');
        logs = { stdout: logStr, stderr: '' };
      } catch (dockerErr: unknown) {
        if ((dockerErr as { statusCode?: number }).statusCode === 404) {
          // Container no longer exists
          logs = { stdout: '', stderr: 'Container not found — it may have been removed.' };
        } else {
          throw dockerErr;
        }
      }
    } else {
      logs = await getServiceLogs(appInstance.swarm_service_id, 200, 50 * 1024);
    }

    res.json({
      app_id: appInstance.id,
      stdout: logs.stdout,
      stderr: logs.stderr,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/apps/:appId/ready
 * Reports whether a freshly deployed app is actually serving traffic yet.
 *
 * After `docker run` returns, the container still needs to boot and Traefik
 * needs to discover its labels and (on first use of a hostname) complete the
 * TLS handshake path. That gap is typically 1-2 minutes, during which the
 * public URL is not usable. This endpoint lets the UI report real progress
 * instead of guessing.
 *
 * Stages: "starting" -> "routing" -> "ready" (or "error")
 */
router.get('/:appId/ready', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId || !appId) {
      throw new ValidationError('Workspace and App ID are required');
    }

    await getWorkspaceById(wsId, userId);

    const result = await dbQuery(
      `SELECT id, app_name, status, subdomain_url FROM app_instances
       WHERE id = $1 AND workspace_id = $2`,
      [appId, wsId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('App instance not found');
    }

    const instance = result.rows[0];
    const url: string | null = instance.subdomain_url;

    // Determine whether the container itself is up on the workspace server.
    let containerRunning = false;
    try {
      const serverResult = await dbQuery(
        'SELECT ipv4_address FROM hetzner_servers WHERE workspace_id = $1',
        [wsId],
      );
      const serverIp = serverResult.rows[0]?.ipv4_address;
      if (serverIp) {
        const wsResult = await dbQuery('SELECT slug FROM workspaces WHERE id = $1', [wsId]);
        const slug = wsResult.rows[0]?.slug || '';
        const containerName = `${instance.app_name}-${slug}`;
        const { defaultSshExecutor } = await import('../services/bootstrapService');
        const output = await defaultSshExecutor(
          serverIp,
          env.HETZNER_SSH_KEY_NAME,
          `docker inspect ${containerName} --format '{{.State.Status}}' 2>/dev/null || echo missing`,
          12000,
        );
        containerRunning = (output.stdout || '').trim() === 'running';
      }
    } catch {
      // SSH unavailable — fall back to the HTTP probe alone.
    }

    // Probe the public URL. Any HTTP response (even 401/404) proves routing works.
    let httpStatus: number | null = null;
    if (url) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const probe = await fetch(url, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
          });
          httpStatus = probe.status;
        } finally {
          clearTimeout(timer);
        }
      } catch {
        httpStatus = null; // Not routable yet.
      }
    }

    const routable = httpStatus !== null && httpStatus < 500;
    let stage: 'starting' | 'routing' | 'ready' | 'error';
    if (routable) {
      stage = 'ready';
    } else if (containerRunning) {
      stage = 'routing';
    } else if (instance.status === 'error') {
      stage = 'error';
    } else {
      stage = 'starting';
    }

    res.json({
      app_id: instance.id,
      app_name: instance.app_name,
      stage,
      ready: stage === 'ready',
      container_running: containerRunning,
      http_status: httpStatus,
      url,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/apps/:appId/metrics
 * Get usage metrics (CPU, memory, network) for an app over time.
 * Query param: hours (default 24, max 168)
 */
router.get('/:appId/metrics', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId, appId } = req.params;
    if (!wsId || !appId) throw new ValidationError('Workspace and App ID required');

    await getWorkspaceById(wsId, userId);

    const hours = Math.min(parseInt(req.query.hours as string) || 24, 168);
    const result = await dbQuery(
      `SELECT cpu_percent, memory_usage_mb, memory_limit_mb, network_rx_bytes, network_tx_bytes, recorded_at
       FROM app_metrics
       WHERE app_instance_id = $1 AND recorded_at > NOW() - INTERVAL '1 hour' * $2
       ORDER BY recorded_at ASC`,
      [appId, hours]
    );

    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/workspaces/:wsId/apps/:appId
 * Uninstall an app instance from a workspace.
 * Removes Docker service, drops tables, archives volume, releases memory,
 * and deregisters the App_Connector.
 */
router.delete('/:appId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId, appId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }
    if (!appId) {
      throw new ValidationError('App ID is required', { field: 'appId' });
    }

    // Verify workspace ownership
    await getWorkspaceById(wsId, userId);

    const result = await uninstallApp(wsId, appId);

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
