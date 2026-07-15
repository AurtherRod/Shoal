import { getCatalog } from '../../../src/services/catalogService';
import * as database from '../../../src/config/database';
import { CatalogUnavailableError } from '../../../src/utils/errors';

jest.mock('../../../src/config/database');

const mockQuery = database.query as jest.MockedFunction<typeof database.query>;

describe('catalogService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getCatalog', () => {
    it('should return catalog entries and available memory budget', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [
            { app_name: 'chatwoot', description: 'Open-source customer engagement platform', memory_mb: 1536 },
            { app_name: 'twenty', description: 'Open-source CRM alternative to Salesforce', memory_mb: 1024 },
          ],
          rowCount: 2,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ used_memory_mb: '1024' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any);

      const result = await getCatalog();

      expect(result.apps).toHaveLength(2);
      expect(result.apps[0]).toEqual({
        app_name: 'chatwoot',
        description: 'Open-source customer engagement platform',
        memory_mb: 1536,
      });
      expect(result.apps[1]).toEqual({
        app_name: 'twenty',
        description: 'Open-source CRM alternative to Salesforce',
        memory_mb: 1024,
      });
      expect(result.available_memory_mb).toBe(6144 - 1024);
    });

    it('should return full budget when no apps are running', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [
            { app_name: 'twenty', description: 'Open-source CRM', memory_mb: 1024 },
          ],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ used_memory_mb: '0' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any);

      const result = await getCatalog();

      expect(result.available_memory_mb).toBe(6144);
    });

    it('should throw CatalogUnavailableError when database query fails', async () => {
      mockQuery.mockRejectedValueOnce(new Error('Connection refused'));

      await expect(getCatalog()).rejects.toMatchObject({
        code: 'CATALOG_UNAVAILABLE',
        statusCode: 503,
        message: 'App catalog temporarily unavailable',
      });
    });

    it('should return descriptions that are at most 200 characters', async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [
            { app_name: 'twenty', description: 'A'.repeat(200), memory_mb: 1024 },
          ],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ used_memory_mb: '0' }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any);

      const result = await getCatalog();

      expect(result.apps[0].description.length).toBeLessThanOrEqual(200);
    });
  });
});
