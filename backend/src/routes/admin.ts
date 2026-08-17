import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { ValidationError, ForbiddenError } from '../utils/errors';

const router = Router();

/**
 * Admin middleware — only allow users with role='admin'
 */
function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  // userId is set by the authenticate middleware
  // We need to check if user is admin
  if (!(req as unknown as { userRole?: string }).userRole) {
    // Fetch role from DB
    query('SELECT role FROM users WHERE id = $1', [req.userId])
      .then((result) => {
        if (result.rows.length === 0 || result.rows[0].role !== 'admin') {
          next(new ForbiddenError('Admin access required'));
        } else {
          (req as unknown as { userRole: string }).userRole = 'admin';
          next();
        }
      })
      .catch(next);
  } else {
    next();
  }
}

router.use(requireAdmin);

// ============ USERS ============

/**
 * GET /api/admin/users
 * List all users with pagination and search
 */
router.get('/users', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = (page - 1) * limit;
    const search = req.query.search as string;

    let whereClause = '';
    const params: unknown[] = [];

    if (search && search.length >= 3) {
      whereClause = 'WHERE u.email ILIKE $1';
      params.push(`%${search}%`);
    }

    const countResult = await query(
      `SELECT COUNT(*) as total FROM users u ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].total);

    const usersResult = await query(
      `SELECT u.id, u.email, u.created_at as registered_at, u.role,
              w.slug as workspace_slug,
              COALESCE(u.is_disabled, false) as is_disabled
       FROM users u
       LEFT JOIN workspaces w ON w.user_id = u.id
       ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    res.json({
      users: usersResult.rows,
      total,
      page,
      limit,
    });
  } catch (err) { next(err); }
});

/**
 * GET /api/admin/users/:userId/details
 * Get detailed info about a user's workspace, apps, and server
 */
router.get('/users/:userId/details', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;

    const wsResult = await query(
      `SELECT w.slug as workspace_slug FROM workspaces w WHERE w.user_id = $1`,
      [userId]
    );

    const workspace_slug = wsResult.rows[0]?.workspace_slug || null;

    let apps: { app_name: string; status: string; memory_limit_mb: number }[] = [];
    let total_memory_mb = 0;

    if (workspace_slug) {
      const appsResult = await query(
        `SELECT ai.app_name, ai.status, ai.memory_limit_mb
         FROM app_instances ai
         JOIN workspaces w ON w.id = ai.workspace_id
         WHERE w.user_id = $1
         ORDER BY ai.app_name`,
        [userId]
      );
      apps = appsResult.rows;
      total_memory_mb = apps.reduce((sum, a) => sum + (a.memory_limit_mb || 0), 0);
    }

    // Fetch server info
    let server = null;
    const serverResult = await query(
      `SELECT hs.id, hs.hetzner_server_id, hs.server_name, hs.ipv4_address, hs.ipv6_address,
              hs.server_type, hs.status, hs.location, hs.error_output, hs.created_at
       FROM hetzner_servers hs
       JOIN workspaces w ON w.id = hs.workspace_id
       WHERE w.user_id = $1`,
      [userId]
    );
    if (serverResult.rows.length > 0) {
      server = serverResult.rows[0];
    }

    res.json({ workspace_slug, apps, total_memory_mb, server });
  } catch (err) { next(err); }
});

/**
 * POST /api/admin/users/:userId/disable
 * Disable a user account
 */
router.post('/users/:userId/disable', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    await query('UPDATE users SET is_disabled = true WHERE id = $1', [userId]);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/**
 * POST /api/admin/users/:userId/enable
 * Re-enable a disabled user account
 */
router.post('/users/:userId/enable', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    await query('UPDATE users SET is_disabled = false WHERE id = $1', [userId]);
    res.json({ success: true });
  } catch (err) { next(err); }
});

/**
 * DELETE /api/admin/users/:userId
 * Permanently delete a user and their workspace/data
 */
router.delete('/users/:userId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    // Cascade delete handles workspaces, app_instances, etc.
    const result = await query('DELETE FROM users WHERE id = $1 RETURNING id', [userId]);
    if (result.rows.length === 0) {
      return next(new (await import('../utils/errors')).NotFoundError('User not found'));
    }
    res.json({ success: true });
  } catch (err) { next(err); }
});

// ============ AUDIT ============

/**
 * GET /api/admin/audit
 * List audit events with filtering and pagination
 */
router.get('/audit', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 25, 100);
    const offset = (page - 1) * limit;
    const eventType = req.query.event_type as string;
    const startDate = req.query.start_date as string;
    const endDate = req.query.end_date as string;
    const search = req.query.search as string;

    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIdx = 1;

    if (eventType) {
      conditions.push(`a.event_type = $${paramIdx++}`);
      params.push(eventType);
    }
    if (startDate) {
      conditions.push(`a.created_at >= $${paramIdx++}`);
      params.push(startDate);
    }
    if (endDate) {
      conditions.push(`a.created_at <= $${paramIdx++}::date + INTERVAL '1 day'`);
      params.push(endDate);
    }
    if (search) {
      conditions.push(`(u.email ILIKE $${paramIdx} OR w.slug ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Check if audit_events table exists, otherwise use agent_audit_log
    let events;
    let total;

    try {
      const countResult = await query(
        `SELECT COUNT(*) as total
         FROM agent_audit_log a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN workspaces w ON w.id = a.workspace_id
         ${whereClause}`,
        params
      );
      total = parseInt(countResult.rows[0].total);

      const eventsResult = await query(
        `SELECT a.id, 'agent_prompt' as event_type, u.email as user_email,
                w.slug as workspace_slug, a.created_at as timestamp,
                json_build_object('prompt', LEFT(a.prompt, 100), 'tokens', a.tokens_used) as details
         FROM agent_audit_log a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN workspaces w ON w.id = a.workspace_id
         ${whereClause}
         ORDER BY a.created_at DESC
         LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
        [...params, limit, offset]
      );
      events = eventsResult.rows;
    } catch {
      total = 0;
      events = [];
    }

    res.json({ events, total, page, limit });
  } catch (err) { next(err); }
});

// ============ WORKSPACES / RESOURCES ============

/**
 * GET /api/admin/workspaces
 * List all workspaces with resource usage
 */
router.get('/workspaces', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = (page - 1) * limit;

    const countResult = await query('SELECT COUNT(*) as total FROM workspaces');
    const total = parseInt(countResult.rows[0].total);

    const wsResult = await query(
      `SELECT w.slug as workspace_slug, u.email as owner_email,
              COUNT(ai.id) as app_count,
              COALESCE(SUM(ai.memory_limit_mb), 0) as total_memory_mb,
              CASE WHEN COUNT(ai.id) FILTER (WHERE ai.status = 'running') > 0 THEN 'active'
                   WHEN COUNT(ai.id) > 0 THEN 'inactive'
                   ELSE 'inactive' END as status
       FROM workspaces w
       JOIN users u ON u.id = w.user_id
       LEFT JOIN app_instances ai ON ai.workspace_id = w.id
       GROUP BY w.slug, u.email, w.created_at
       ORDER BY w.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    // Get apps per workspace for expanded view
    const workspaces = await Promise.all(
      wsResult.rows.map(async (ws) => {
        const appsResult = await query(
          `SELECT ai.app_name, ai.memory_limit_mb as memory_mb, ai.status,
                  CASE WHEN ai.status = 'running' AND ai.deployed_at IS NOT NULL
                       THEN EXTRACT(EPOCH FROM (NOW() - ai.deployed_at)) / 3600
                       ELSE 0 END as uptime_hours
           FROM app_instances ai
           JOIN workspaces w ON w.id = ai.workspace_id
           WHERE w.slug = $1`,
          [ws.workspace_slug]
        );
        return {
          ...ws,
          app_count: parseInt(ws.app_count),
          total_memory_mb: parseInt(ws.total_memory_mb),
          apps: appsResult.rows.map((a) => ({
            app_name: a.app_name,
            memory_mb: a.memory_mb,
            status: a.status,
            uptime: a.uptime_hours > 0 ? `${Math.round(a.uptime_hours)}h` : '—',
          })),
        };
      })
    );

    res.json({ workspaces, total, page, limit });
  } catch (err) { next(err); }
});

// ============ CATALOG MANAGEMENT ============

/**
 * GET /api/admin/catalog
 * List all catalog entries with status for management
 */
router.get('/catalog', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT app_name, description, memory_mb, docker_image, image_tag, category, status, logo_url FROM app_catalog ORDER BY category, app_name'
    );
    res.json({ apps: result.rows });
  } catch (err) { next(err); }
});

/**
 * PUT /api/admin/catalog/:appName/status
 * Update app catalog status (production, coming-soon, disabled)
 */
router.put('/catalog/:appName/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { appName } = req.params;
    const { status } = req.body;

    const validStatuses = ['production', 'coming-soon', 'disabled'];
    if (!status || !validStatuses.includes(status)) {
      throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`, { field: 'status' });
    }

    const result = await query(
      'UPDATE app_catalog SET status = $1 WHERE app_name = $2 RETURNING app_name, status',
      [status, appName]
    );

    if (result.rows.length === 0) {
      throw new ValidationError('App not found in catalog', { field: 'appName' });
    }

    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

/**
 * PUT /api/admin/catalog/:appName
 * Update app catalog entry details
 */
router.put('/catalog/:appName', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { appName } = req.params;
    const { description, memory_mb, docker_image, image_tag, category, status } = req.body;

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (description !== undefined) { updates.push(`description = $${paramIndex++}`); values.push(description); }
    if (memory_mb !== undefined) { updates.push(`memory_mb = $${paramIndex++}`); values.push(memory_mb); }
    if (docker_image !== undefined) { updates.push(`docker_image = $${paramIndex++}`); values.push(docker_image); }
    if (image_tag !== undefined) { updates.push(`image_tag = $${paramIndex++}`); values.push(image_tag); }
    if (category !== undefined) { updates.push(`category = $${paramIndex++}`); values.push(category); }
    if (status !== undefined) { updates.push(`status = $${paramIndex++}`); values.push(status); }

    if (updates.length === 0) {
      throw new ValidationError('No fields to update');
    }

    values.push(appName);
    const result = await query(
      `UPDATE app_catalog SET ${updates.join(', ')} WHERE app_name = $${paramIndex} RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      throw new ValidationError('App not found in catalog', { field: 'appName' });
    }

    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

export default router;
