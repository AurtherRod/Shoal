import { Router, Request, Response, NextFunction } from 'express';
import { getCatalog } from '../services/catalogService';
import { query } from '../config/database';
import { ValidationError } from '../utils/errors';

const router = Router();

/**
 * GET /api/catalog
 * Returns the list of available apps and remaining memory budget.
 * Requires authentication.
 */
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const catalog = await getCatalog();

    res.json({
      apps: catalog.apps,
      available_memory_mb: catalog.available_memory_mb,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/catalog
 * Add a new app to the catalog (admin only).
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { app_name, description, memory_mb, docker_image, image_tag, default_env, required_ports } = req.body;

    if (!app_name || !docker_image || !image_tag) {
      throw new ValidationError('app_name, docker_image, and image_tag are required');
    }

    const result = await query(
      `INSERT INTO app_catalog (app_name, description, memory_mb, docker_image, image_tag, default_env, required_ports)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        app_name,
        description || '',
        memory_mb || 512,
        docker_image,
        image_tag || 'latest',
        default_env ? JSON.stringify(default_env) : '{}',
        required_ports ? JSON.stringify(required_ports) : '{"http": 3000}',
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
