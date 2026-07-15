import { TwentyConnector } from '../../../src/connectors/twentyConnector';
import { ConnectorConfig } from '../../../src/connectors/baseConnector';

// Mock global fetch
const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe('TwentyConnector', () => {
  let connector: TwentyConnector;
  const config: ConnectorConfig = {
    baseUrl: 'http://twenty-ws1:3000',
    credentials: { apiKey: 'test-api-key-123' },
    workspaceId: 'ws-uuid-123',
    appInstanceId: 'app-uuid-456',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    connector = new TwentyConnector(config);
  });

  describe('getSchema', () => {
    it('should return the Twenty CRM schema definition', async () => {
      const schema = await connector.getSchema();

      expect(schema.appName).toBe('twenty');
      expect(schema.version).toBe('1.0.0');
      expect(schema.entities).toHaveLength(3);
    });

    it('should include contacts, companies, and deals entities', async () => {
      const schema = await connector.getSchema();
      const entityNames = schema.entities.map((e) => e.name);

      expect(entityNames).toContain('contacts');
      expect(entityNames).toContain('companies');
      expect(entityNames).toContain('deals');
    });

    it('should include field definitions for each entity', async () => {
      const schema = await connector.getSchema();
      const contacts = schema.entities.find((e) => e.name === 'contacts');

      expect(contacts).toBeDefined();
      expect(contacts!.fields.length).toBeGreaterThan(0);
      expect(contacts!.fields.find((f) => f.name === 'email')).toBeDefined();
    });

    it('should include description for entities', async () => {
      const schema = await connector.getSchema();

      for (const entity of schema.entities) {
        expect(entity.description).toBeTruthy();
        expect(entity.description.length).toBeGreaterThan(0);
      }
    });
  });

  describe('query', () => {
    it('should query contacts with correct API path', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: '1', firstName: 'John' }], totalCount: 1 }),
      });

      const result = await connector.query({ entity: 'contacts' });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://twenty-ws1:3000/api/people',
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should query companies with correct API path', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: '1', name: 'Acme' }], totalCount: 1 }),
      });

      await connector.query({ entity: 'companies' });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://twenty-ws1:3000/api/companies',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should query deals with correct API path', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: '1', name: 'Big Deal' }], totalCount: 1 }),
      });

      await connector.query({ entity: 'deals' });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://twenty-ws1:3000/api/opportunities',
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should include limit and offset query params', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [], totalCount: 0 }),
      });

      await connector.query({ entity: 'contacts', limit: 10, offset: 20 });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('limit=10'),
        expect.anything()
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('offset=20'),
        expect.anything()
      );
    });

    it('should include orderBy and orderDirection params', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [], totalCount: 0 }),
      });

      await connector.query({ entity: 'contacts', orderBy: 'createdAt', orderDirection: 'desc' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('orderBy=createdAt'),
        expect.anything()
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('order=desc'),
        expect.anything()
      );
    });

    it('should include filter params', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [], totalCount: 0 }),
      });

      await connector.query({
        entity: 'contacts',
        filters: { email: 'test@example.com' },
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('filter[email]=test%40example.com'),
        expect.anything()
      );
    });

    it('should set hasMore correctly when more results exist', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: '1' }, { id: '2' }], totalCount: 10 }),
      });

      const result = await connector.query({ entity: 'contacts', limit: 2, offset: 0 });

      expect(result.hasMore).toBe(true);
      expect(result.total).toBe(10);
    });

    it('should set hasMore to false when no more results', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ id: '1' }], totalCount: 1 }),
      });

      const result = await connector.query({ entity: 'contacts', limit: 10, offset: 0 });

      expect(result.hasMore).toBe(false);
    });

    it('should throw error for unknown entity', async () => {
      await expect(connector.query({ entity: 'nonexistent' })).rejects.toThrow(
        'Unknown entity: nonexistent'
      );
    });

    it('should throw error when API returns non-ok response', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });

      await expect(connector.query({ entity: 'contacts' })).rejects.toThrow(
        'Connector request failed'
      );
    });

    it('should pass Bearer auth header from apiKey credential', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [], totalCount: 0 }),
      });

      await connector.query({ entity: 'contacts' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-api-key-123',
          }),
        })
      );
    });
  });

  describe('getRecentEvents', () => {
    it('should fetch activities since a given date', async () => {
      const since = new Date('2024-01-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            { id: 'act-1', type: 'created', targetEntity: 'contacts', createdAt: '2024-01-02T00:00:00Z' },
          ],
        }),
      });

      const events = await connector.getRecentEvents(since);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/activities'),
        expect.anything()
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('filter[createdAt][gte]'),
        expect.anything()
      );
      expect(events).toHaveLength(1);
      expect(events[0].id).toBe('act-1');
      expect(events[0].type).toBe('created');
      expect(events[0].entity).toBe('contacts');
    });

    it('should return empty array when no recent events', async () => {
      const since = new Date('2024-01-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [] }),
      });

      const events = await connector.getRecentEvents(since);

      expect(events).toEqual([]);
    });

    it('should handle missing data fields gracefully', async () => {
      const since = new Date('2024-01-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [{ id: 'act-1' }], // Missing type and targetEntity
        }),
      });

      const events = await connector.getRecentEvents(since);

      expect(events[0].type).toBe('unknown');
      expect(events[0].entity).toBe('unknown');
    });
  });

  describe('authentication', () => {
    it('should use Token auth when credentials have token field', async () => {
      const tokenConfig: ConnectorConfig = {
        ...config,
        credentials: { token: 'my-token' },
      };
      const tokenConnector = new TwentyConnector(tokenConfig);

      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [], totalCount: 0 }),
      });

      await tokenConnector.query({ entity: 'contacts' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Token my-token',
          }),
        })
      );
    });
  });
});
