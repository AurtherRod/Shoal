import { Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { ForbiddenError, NotFoundError } from '../utils/errors';

/**
 * Workspace ownership middleware.
 * Verifies that the authenticated user owns the workspace referenced by `:wsId` param.
 * 
 * - Returns 404 NOT_FOUND if the workspace does not exist.
 * - Returns 403 FORBIDDEN if the user does not own the workspace.
 * - On success, attaches the workspace info to `req.workspace` and calls next().
 * 
 * Must be applied after the authenticate middleware (requires `req.userId`).
 */
export async function workspaceOwnership(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const wsId = req.params.wsId;
    const userId = req.userId;

    if (!userId) {
      next(new ForbiddenError('Authentication required'));
      return;
    }

    if (!wsId) {
      next(new NotFoundError('Workspace ID is required'));
      return;
    }

    const result = await query(
      'SELECT id, user_id, slug, db_schema_name, db_role_name, created_at, updated_at FROM workspaces WHERE id = $1',
      [wsId]
    );

    if (result.rows.length === 0) {
      next(new NotFoundError('Workspace not found'));
      return;
    }

    const workspace = result.rows[0];

    if (workspace.user_id !== userId) {
      next(new ForbiddenError('You do not have access to this workspace'));
      return;
    }

    // Attach workspace info to request for downstream handlers
    req.workspace = {
      id: workspace.id,
      user_id: workspace.user_id,
      slug: workspace.slug,
      db_schema_name: workspace.db_schema_name,
      db_role_name: workspace.db_role_name,
      created_at: workspace.created_at,
      updated_at: workspace.updated_at,
    };

    next();
  } catch (error) {
    next(error);
  }
}
