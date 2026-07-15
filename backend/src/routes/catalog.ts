import { Router, Request, Response, NextFunction } from 'express';
import { getCatalog } from '../services/catalogService';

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

export default router;
