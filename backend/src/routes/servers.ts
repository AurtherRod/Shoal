/**
 * Server Routes — Hetzner Cloud server management endpoints.
 *
 * Exports:
 * - serverRoutes: User-facing routes (mounted at /api/workspaces/:wsId/server)
 * - serverAdminRoutes: Admin-facing routes (mounted at /api/admin)
 *
 * Endpoints:
 * - GET /api/workspaces/:wsId/server           — user server status
 * - POST /api/admin/users/:userId/approve      — admin approval + provisioning
 * - POST /api/admin/servers/:serverId/stop     — admin stop server
 * - POST /api/admin/servers/:serverId/start    — admin start server
 * - DELETE /api/admin/servers/:serverId        — admin delete server
 * - POST /api/admin/servers/:serverId/retry    — admin retry provisioning
 */

import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { env } from '../config/env';
import { HetznerConnector } from '../connectors/hetznerConnector';
import { ProvisioningService } from '../services/provisioningService';
import { BootstrapService } from '../services/bootstrapService';
import { ServerStatusService } from '../services/serverStatusService';
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../utils/errors';

// --- Service instantiation ---

function createProvisioningService(): ProvisioningService {
  const connector = new HetznerConnector({ apiToken: env.HETZNER_API_TOKEN });
  const bootstrap = new BootstrapService();
  return new ProvisioningService(connector, bootstrap);
}

function createServerStatusService(): ServerStatusService {
  const connector = new HetznerConnector({ apiToken: env.HETZNER_API_TOKEN });
  return new ServerStatusService(connector);
}

// --- Middleware ---

/**
 * Middleware to check that HETZNER_API_TOKEN is configured.
 * Returns 503 if not set.
 */
function requireHetznerConfig(_req: Request, _res: Response, next: NextFunction) {
  if (!env.HETZNER_API_TOKEN) {
    return next(new ServiceUnavailableError('Hetzner integration is not configured'));
  }
  next();
}

/**
 * Admin middleware — only allow users with role='admin'
 */
async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    const result = await query('SELECT role FROM users WHERE id = $1', [req.userId]);
    if (result.rows.length === 0 || result.rows[0].role !== 'admin') {
      return next(new ForbiddenError('Admin access required'));
    }
    next();
  } catch (err) {
    next(err);
  }
}

// --- Email-to-slug derivation ---

/**
 * Derives a workspace slug from an email address.
 * Takes the local part (before @), lowercases it, replaces non-alphanumeric
 * characters with hyphens, collapses multiple hyphens, trims leading/trailing
 * hyphens, and truncates to 63 characters.
 *
 * Returns 'user' if the result would be empty.
 */
export function deriveSlugFromEmail(email: string): string {
  const localPart = email.split('@')[0] || '';
  const slug = localPart
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')  // non-alphanumeric → hyphens
    .replace(/-+/g, '-')          // collapse multiple hyphens
    .replace(/^-|-$/g, '')        // trim leading/trailing hyphens
    .substring(0, 63);            // max 63 chars
  return slug || 'user';
}

// --- Approval logic ---

export interface ApprovalResult {
  userId: string;
  workspaceSlug: string;
  server: {
    serverId?: string;
    hetznerServerId?: number | null;
    ipv4Address?: string | null;
    ipv6Address?: string | null;
    status: string;
    serverType: string;
  };
}

/**
 * Admin approval logic: validates user, creates workspace, provisions server.
 *
 * Requirements covered: 8.1, 8.2, 8.3, 8.5, 8.6, 8.7
 *
 * Flow:
 * 1. Validate user exists with status "pending_approval"
 * 2. Create workspace from email slug (lowercase, non-alphanumeric → hyphens, max 63 chars)
 * 3. Check for existing Server_Record (idempotent: skip provisioning if exists)
 * 4. Trigger ProvisioningService.provisionServer()
 * 5. Update user status to "approved"
 */
export async function approveUser(userId: string, serverTypeOverride?: string): Promise<ApprovalResult> {
  const provisioningService = createProvisioningService();

  // 1. Validate user exists and status allows provisioning (Req 8.6)
  const userResult = await query(
    'SELECT id, email, status FROM users WHERE id = $1',
    [userId],
  );

  if (userResult.rows.length === 0) {
    throw new ValidationError('User not found', { userId });
  }

  const userStatus = userResult.rows[0].status;
  // Allow both "pending_approval" (first time) and "approved" (re-provision after server deletion)
  if (userStatus !== 'pending_approval' && userStatus !== 'approved') {
    throw new ValidationError('User cannot be approved', {
      userId,
      currentStatus: userStatus,
    });
  }

  // 2. Create workspace from email slug (Req 8.2)
  const email = userResult.rows[0].email;
  const slug = deriveSlugFromEmail(email);

  let workspaceId: string;
  const existingWs = await query('SELECT id FROM workspaces WHERE user_id = $1', [userId]);

  if (existingWs.rows.length > 0) {
    workspaceId = existingWs.rows[0].id;
  } else {
    // Check if slug is already taken by another user
    const slugCheck = await query('SELECT id FROM workspaces WHERE slug = $1', [slug]);
    if (slugCheck.rows.length > 0) {
      throw new ValidationError('Workspace slug already taken. A workspace with this name already exists.', {
        userId,
        slug,
      });
    }

    // Create workspace — if this fails, don't proceed with provisioning (Req 8.7)
    try {
      const wsResult = await query(
        'INSERT INTO workspaces (user_id, slug) VALUES ($1, $2) RETURNING id',
        [userId, slug],
      );
      workspaceId = wsResult.rows[0].id;
    } catch (error) {
      // Workspace creation failed — preserve "pending_approval" status
      const message = error instanceof Error ? error.message : String(error);
      throw new ValidationError('Workspace creation failed', {
        userId,
        reason: message,
      });
    }
  }

  // 3. Check for existing Server_Record — idempotent (Req 8.5)
  const existingServer = await provisioningService.getServerByWorkspace(workspaceId);
  if (
    existingServer &&
    ['provisioning', 'initializing', 'running', 'stopping', 'off'].includes(existingServer.status)
  ) {
    // Skip provisioning, return existing server details
    await query("UPDATE users SET status = 'approved' WHERE id = $1", [userId]);
    return {
      userId,
      workspaceSlug: slug,
      server: {
        serverId: existingServer.id,
        hetznerServerId: existingServer.hetzner_server_id,
        ipv4Address: existingServer.ipv4_address,
        ipv6Address: existingServer.ipv6_address,
        status: existingServer.status,
        serverType: existingServer.server_type,
      },
    };
  }

  // 4. Trigger provisioning (Req 8.3)
  const serverType = serverTypeOverride || env.HETZNER_DEFAULT_SERVER_TYPE;
  const result = await provisioningService.provisionServer(workspaceId, serverType);

  // 5. Update user status to "approved"
  await query("UPDATE users SET status = 'approved' WHERE id = $1", [userId]);

  return {
    userId,
    workspaceSlug: slug,
    server: {
      serverId: result.serverId,
      hetznerServerId: result.hetznerServerId,
      ipv4Address: result.ipv4Address,
      ipv6Address: result.ipv6Address,
      status: result.status,
      serverType: result.serverType,
    },
  };
}

// ============ USER ROUTES ============

export const serverRoutes = Router({ mergeParams: true });

// All user server routes require Hetzner to be configured
serverRoutes.use(requireHetznerConfig);

/**
 * GET /api/workspaces/:wsId/server
 * Get server status for the authenticated user's workspace.
 */
serverRoutes.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    // The wsId comes from the parent mount path param
    const wsId = req.params.wsId;

    // Verify user owns this workspace
    const wsResult = await query(
      'SELECT id FROM workspaces WHERE id = $1 AND user_id = $2',
      [wsId, req.userId],
    );
    if (wsResult.rows.length === 0) {
      return next(new NotFoundError('Workspace not found'));
    }

    const statusService = createServerStatusService();
    const status = await statusService.getStatus(wsId);

    if (!status) {
      return res.json({ server: null, message: 'No server provisioned for this workspace' });
    }

    res.json({ server: status });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/server/stats
 * Get live resource stats (CPU, memory, disk) from the user's Hetzner server.
 */
serverRoutes.get('/stats', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wsId = req.params.wsId;

    // Verify user owns this workspace
    const wsResult = await query(
      'SELECT id FROM workspaces WHERE id = $1 AND user_id = $2',
      [wsId, req.userId],
    );
    if (wsResult.rows.length === 0) {
      return next(new NotFoundError('Workspace not found'));
    }

    // Get server IP
    const serverResult = await query(
      'SELECT ipv4_address, server_type FROM hetzner_servers WHERE workspace_id = $1',
      [wsId],
    );

    if (serverResult.rows.length === 0 || !serverResult.rows[0].ipv4_address) {
      return res.json({ stats: null, message: 'No server linked' });
    }

    const serverIp = serverResult.rows[0].ipv4_address;
    const serverType = serverResult.rows[0].server_type;

    // SSH into server and get stats
    const { defaultSshExecutor } = await import('../services/bootstrapService');
    const statsCommand = `echo "CPU_CORES:$(nproc)" && echo "MEM_TOTAL:$(free -m | awk '/^Mem:/{print $2}')" && echo "MEM_USED:$(free -m | awk '/^Mem:/{print $3}')" && echo "DISK_TOTAL:$(df -BM / | awk 'NR==2{print $2}' | tr -d 'M')" && echo "DISK_USED:$(df -BM / | awk 'NR==2{print $3}' | tr -d 'M')" && echo "LOAD:$(cat /proc/loadavg | awk '{print $1}')" && echo "CONTAINERS:$(docker ps -q 2>/dev/null | wc -l)"`;

    const output = await defaultSshExecutor(serverIp, env.HETZNER_SSH_KEY_NAME, statsCommand, 10000);
    const outputStr = typeof output === 'string' ? output : (output as { stdout?: string })?.stdout || '';

    // Parse output
    const stats: Record<string, string> = {};
    for (const line of outputStr.split('\n')) {
      const [key, value] = line.split(':');
      if (key && value) stats[key.trim()] = value.trim();
    }

    res.json({
      stats: {
        cpu_cores: parseInt(stats.CPU_CORES) || 0,
        memory_total_mb: parseInt(stats.MEM_TOTAL) || 0,
        memory_used_mb: parseInt(stats.MEM_USED) || 0,
        memory_available_mb: (parseInt(stats.MEM_TOTAL) || 0) - (parseInt(stats.MEM_USED) || 0),
        disk_total_mb: parseInt(stats.DISK_TOTAL) || 0,
        disk_used_mb: parseInt(stats.DISK_USED) || 0,
        load_average: parseFloat(stats.LOAD) || 0,
        running_containers: parseInt(stats.CONTAINERS) || 0,
        server_type: serverType,
      },
    });
  } catch (err) {
    // If SSH fails, return null stats instead of error
    res.json({ stats: null, message: 'Unable to fetch server stats' });
  }
});

// ============ ADMIN ROUTES ============

export const serverAdminRoutes = Router();

// All admin server routes require Hetzner to be configured
serverAdminRoutes.use(requireHetznerConfig);

/**
 * POST /api/admin/users/:userId/approve
 * Approve a user and trigger server provisioning.
 */
serverAdminRoutes.post('/users/:userId/approve', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const { server_type } = req.body || {};

    const result = await approveUser(userId, server_type);

    res.json({
      success: true,
      user_id: result.userId,
      workspace_slug: result.workspaceSlug,
      server: result.server,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/servers/:serverId/stop
 * Stop a user's server.
 */
serverAdminRoutes.post('/servers/:serverId/stop', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId } = req.params;
    const provisioningService = createProvisioningService();
    const result = await provisioningService.stopServer(serverId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/servers/:serverId/start
 * Start a user's server.
 */
serverAdminRoutes.post('/servers/:serverId/start', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId } = req.params;
    const provisioningService = createProvisioningService();
    const result = await provisioningService.startServer(serverId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/admin/servers/:serverId
 * Delete a user's server.
 */
serverAdminRoutes.delete('/servers/:serverId', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId } = req.params;
    const provisioningService = createProvisioningService();
    const result = await provisioningService.deleteServer(serverId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/servers/:serverId/retry
 * Retry provisioning for a failed server.
 */
serverAdminRoutes.post('/servers/:serverId/retry', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId } = req.params;
    const provisioningService = createProvisioningService();
    const result = await provisioningService.retryProvision(serverId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});
