import { Router, Request, Response, NextFunction } from 'express';
import { createWorkspace, getWorkspaceById, getWorkspaceByUserId } from '../services/workspaceService';
import { ValidationError } from '../utils/errors';

const router = Router();

/**
 * POST /api/workspaces
 * Create a new workspace for the authenticated user.
 * Requires authentication (userId from JWT middleware).
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { slug } = req.body;
    if (!slug) {
      throw new ValidationError('Slug is required', { field: 'slug' });
    }

    const workspace = await createWorkspace(userId, slug);

    res.status(201).json({
      id: workspace.id,
      slug: workspace.slug,
      created_at: workspace.created_at,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces
 * Retrieve the current user's workspace (one workspace per user).
 * Returns the workspace object or null if user has no workspace.
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const workspace = await getWorkspaceByUserId(userId);
    if (!workspace) {
      return res.status(200).json(null);
    }

    res.status(200).json({
      id: workspace.id,
      slug: workspace.slug,
      db_schema_name: workspace.db_schema_name,
      created_at: workspace.created_at,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:id
 * Retrieve workspace details for the authenticated user.
 * Returns 404 if workspace not found, 403 if user doesn't own it.
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { id } = req.params;
    const workspace = await getWorkspaceById(id, userId);

    res.status(200).json({
      id: workspace.id,
      slug: workspace.slug,
      db_schema_name: workspace.db_schema_name,
      created_at: workspace.created_at,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
