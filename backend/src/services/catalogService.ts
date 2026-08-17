import { query } from '../config/database';
import { CatalogUnavailableError } from '../utils/errors';

export interface CatalogEntry {
  app_name: string;
  description: string;
  long_description: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
  logo_url: string;
  category: string;
  status: string;
  tier: string;
}

export interface CatalogResponse {
  apps: CatalogEntry[];
  available_memory_mb: number;
}

const TOTAL_APP_BUDGET_MB = 6144;

/**
 * Retrieves the app catalog with available memory budget.
 * Queries the app_catalog table and calculates remaining memory
 * by subtracting sum of running app instance memory limits from 6144 MB.
 */
export async function getCatalog(): Promise<CatalogResponse> {
  try {
    const [catalogResult, memoryResult] = await Promise.all([
      query('SELECT app_name, description, long_description, memory_mb, docker_image, image_tag, logo_url, category, status, tier FROM app_catalog ORDER BY app_name'),
      query(
        `SELECT COALESCE(SUM(memory_limit_mb), 0) AS used_memory_mb
         FROM app_instances
         WHERE status IN ('running', 'deploying')`
      ),
    ]);

    const apps: CatalogEntry[] = catalogResult.rows.map((row) => ({
      app_name: row.app_name,
      description: row.description,
      long_description: row.long_description || '',
      memory_mb: row.memory_mb,
      docker_image: row.docker_image,
      image_tag: row.image_tag || 'latest',
      logo_url: row.logo_url || '',
      category: row.category || 'utility',
      status: row.status || 'production',
      tier: row.tier || 'lite',
    }));

    const usedMemoryMb = parseInt(memoryResult.rows[0].used_memory_mb, 10);
    const available_memory_mb = TOTAL_APP_BUDGET_MB - usedMemoryMb;

    return { apps, available_memory_mb };
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      throw error;
    }
    throw new CatalogUnavailableError('App catalog temporarily unavailable');
  }
}
