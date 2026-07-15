import { ChatwootConnector } from '../../../src/connectors/chatwootConnector';
import { ConnectorConfig } from '../../../src/connectors/baseConnector';

// Mock global fetch
const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe('ChatwootConnector', () => {
  let connector: ChatwootConnector;
  const config: ConnectorConfig = {
    baseUrl: 'http://chatwoot-ws1:3000',
    credentials: { token: 'cw-user-token-abc' },
    workspaceId: 'ws-uuid-123',
    appInstanceId: 'app-uuid-789',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    connector = new ChatwootConnector(config);
  });

  describe('getSchema', () => {
    it('should return the Chatwoot schema definition', async () => {
      const schema = await connector.getSchema();

      expect(schema.appName).toBe('chatwoot');
      expect(schema.version).toBe('1.0.0');
      expect(schema.entities).toHaveLength(3);
    });

    it('should include conversations, messages, and contacts entities', async () => {
      const schema = await connector.getSchema();
      const entityNames = schema.entities.map((e) => e.name);

      expect(entityNames).toContain('conversations');
      expect(entityNames).toContain('messages');
      expect(entityNames).toContain('contacts');
    });

    it('should include field definitions for conversations', async () => {
      const schema = await connector.getSchema();
      const conversations = schema.entities.find((e) => e.name === 'conversations');

      expect(conversations).toBeDefined();
      expect(conversations!.fields.find((f) => f.name === 'status')).toBeDefined();
      expect(conversations!.fields.find((f) => f.name === 'assigneeId')).toBeDefined();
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
    it('should query conversations with correct API path', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [{ id: 1, status: 'open' }], meta: { allCount: 1 } },
        }),
      });

      const result = await connector.query({ entity: 'conversations' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/conversations'),
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should query contacts with correct API path', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [{ id: 1, name: 'John Doe' }], meta: { allCount: 1 } },
        }),
      });

      const result = await connector.query({ entity: 'contacts' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/contacts'),
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.data).toHaveLength(1);
    });

    it('should query messages as nested resource under conversation', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          payload: [
            { id: 1, content: 'Hello', messageType: 'incoming' },
            { id: 2, content: 'Hi there', messageType: 'outgoing' },
          ],
        }),
      });

      const result = await connector.query({
        entity: 'messages',
        filters: { conversationId: 42 },
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/conversations/42/messages'),
        expect.anything()
      );
      expect(result.data).toHaveLength(2);
    });

    it('should limit messages when limit param is provided', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          payload: [
            { id: 1, content: 'Hello' },
            { id: 2, content: 'Hi' },
            { id: 3, content: 'Bye' },
          ],
        }),
      });

      const result = await connector.query({
        entity: 'messages',
        filters: { conversationId: 1 },
        limit: 2,
      });

      expect(result.data).toHaveLength(2);
      expect(result.hasMore).toBe(true);
    });

    it('should include pagination as page parameter', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [], meta: { allCount: 50 } },
        }),
      });

      await connector.query({ entity: 'conversations', limit: 25, offset: 25 });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('page=2'),
        expect.anything()
      );
    });

    it('should include status filter', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [], meta: { allCount: 0 } },
        }),
      });

      await connector.query({
        entity: 'conversations',
        filters: { status: 'open' },
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('status=open'),
        expect.anything()
      );
    });

    it('should include inbox_id filter', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [], meta: { allCount: 0 } },
        }),
      });

      await connector.query({
        entity: 'conversations',
        filters: { inboxId: 5 },
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('inbox_id=5'),
        expect.anything()
      );
    });

    it('should set hasMore correctly based on pagination', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: new Array(25).fill({ id: 1 }), meta: { allCount: 100 } },
        }),
      });

      const result = await connector.query({ entity: 'conversations', limit: 25, offset: 0 });

      expect(result.hasMore).toBe(true);
      expect(result.total).toBe(100);
    });

    it('should throw error for unknown entity', async () => {
      await expect(connector.query({ entity: 'nonexistent' })).rejects.toThrow(
        'Unknown entity: nonexistent'
      );
    });

    it('should throw error when API returns non-ok response', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
      });

      await expect(connector.query({ entity: 'conversations' })).rejects.toThrow(
        'Connector request failed'
      );
    });

    it('should pass Token auth header from token credential', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [], meta: { allCount: 0 } },
        }),
      });

      await connector.query({ entity: 'conversations' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Token cw-user-token-abc',
          }),
        })
      );
    });
  });

  describe('getRecentEvents', () => {
    it('should fetch recent conversations as events', async () => {
      const since = new Date('2024-01-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            payload: [
              { id: 1, last_activity_at: '2024-01-02T00:00:00Z', status: 'open' },
              { id: 2, last_activity_at: '2024-01-03T00:00:00Z', status: 'resolved' },
            ],
          },
        }),
      });

      const events = await connector.getRecentEvents(since);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/conversations'),
        expect.anything()
      );
      expect(events).toHaveLength(2);
      expect(events[0].type).toBe('conversation_activity');
      expect(events[0].entity).toBe('conversations');
    });

    it('should filter out conversations older than since date', async () => {
      const since = new Date('2024-01-15T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            payload: [
              { id: 1, last_activity_at: '2024-01-20T00:00:00Z' }, // After since
              { id: 2, last_activity_at: '2024-01-10T00:00:00Z' }, // Before since
            ],
          },
        }),
      });

      const events = await connector.getRecentEvents(since);

      expect(events).toHaveLength(1);
      expect(events[0].id).toBe('1');
    });

    it('should return empty array when no recent events exist', async () => {
      const since = new Date('2024-06-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            payload: [
              { id: 1, last_activity_at: '2024-01-01T00:00:00Z' },
            ],
          },
        }),
      });

      const events = await connector.getRecentEvents(since);

      expect(events).toEqual([]);
    });

    it('should handle missing last_activity_at field', async () => {
      const since = new Date('2024-01-01T00:00:00Z');
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            payload: [
              { id: 1 }, // Missing last_activity_at
            ],
          },
        }),
      });

      const events = await connector.getRecentEvents(since);

      // Should be filtered out since activity time defaults to 0
      expect(events).toEqual([]);
    });
  });

  describe('authentication', () => {
    it('should use Bearer auth when credentials have apiKey field', async () => {
      const apiKeyConfig: ConnectorConfig = {
        ...config,
        credentials: { apiKey: 'my-api-key' },
      };
      const apiKeyConnector = new ChatwootConnector(apiKeyConfig);

      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { payload: [], meta: { allCount: 0 } },
        }),
      });

      await apiKeyConnector.query({ entity: 'conversations' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-api-key',
          }),
        })
      );
    });
  });
});
