import request from 'supertest';
import express from 'express';
import catalogRoutes from '../../../src/routes/catalog';
import { errorHandler } from '../../../src/middleware/errorHandler';
import * as catalogService from '../../../src/services/catalogService';
import { CatalogUnavailableError } from '../../../src/utils/errors';

jest.mock('../../../src/services/catalogService');

const mockGetCatalog = catalogService.getCatalog as jest.MockedFunction<
  typeof catalogService.getCatalog
>;

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/catalog', catalogRoutes);
  app.use(errorHandler);
  return app;
}

describe('GET /api/catalog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return 200 with catalog apps and available memory', async () => {
    const app = createTestApp();
    mockGetCatalog.mockResolvedValueOnce({
      apps: [
        { app_name: 'twenty', description: 'Open-source CRM alternative to Salesforce', memory_mb: 1024 },
        { app_name: 'chatwoot', description: 'Open-source customer engagement platform', memory_mb: 1536 },
      ],
      available_memory_mb: 3584,
    });

    const res = await request(app).get('/api/catalog');

    expect(res.status).toBe(200);
    expect(res.body.apps).toHaveLength(2);
    expect(res.body.apps[0]).toEqual({
      app_name: 'twenty',
      description: 'Open-source CRM alternative to Salesforce',
      memory_mb: 1024,
    });
    expect(res.body.apps[1]).toEqual({
      app_name: 'chatwoot',
      description: 'Open-source customer engagement platform',
      memory_mb: 1536,
    });
    expect(res.body.available_memory_mb).toBe(3584);
  });

  it('should return 503 when catalog is unavailable', async () => {
    const app = createTestApp();
    mockGetCatalog.mockRejectedValueOnce(
      new CatalogUnavailableError('App catalog temporarily unavailable')
    );

    const res = await request(app).get('/api/catalog');

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('CATALOG_UNAVAILABLE');
    expect(res.body.error.message).toBe('App catalog temporarily unavailable');
  });

  it('should return available_memory_mb as full budget when no apps deployed', async () => {
    const app = createTestApp();
    mockGetCatalog.mockResolvedValueOnce({
      apps: [
        { app_name: 'twenty', description: 'CRM app', memory_mb: 1024 },
      ],
      available_memory_mb: 6144,
    });

    const res = await request(app).get('/api/catalog');

    expect(res.status).toBe(200);
    expect(res.body.available_memory_mb).toBe(6144);
  });
});
