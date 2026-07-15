/**
 * Chatwoot Connector
 *
 * Implements the AppConnector interface for Chatwoot.
 * Chatwoot is a customer messaging platform that exposes conversations,
 * messages, and contacts through its REST API.
 * This connector normalizes those APIs for the Shoal_Agent.
 */

import {
  BaseConnector,
  ConnectorSchema,
  QueryParams,
  QueryResult,
  ConnectorEvent,
  ConnectorConfig,
} from './baseConnector';

/**
 * Chatwoot schema definition.
 * Describes the entities and fields available through this connector.
 */
const CHATWOOT_SCHEMA: ConnectorSchema = {
  appName: 'chatwoot',
  version: '1.0.0',
  entities: [
    {
      name: 'conversations',
      description: 'Customer support conversations and threads',
      fields: [
        { name: 'id', type: 'number', description: 'Unique conversation identifier' },
        { name: 'inboxId', type: 'number', description: 'Inbox the conversation belongs to' },
        { name: 'contactId', type: 'number', description: 'Associated contact' },
        { name: 'status', type: 'string', description: 'Status: open, resolved, pending' },
        { name: 'assigneeId', type: 'number', description: 'Assigned agent ID' },
        { name: 'subject', type: 'string', description: 'Conversation subject' },
        { name: 'lastActivityAt', type: 'datetime', description: 'Last activity timestamp' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
    {
      name: 'messages',
      description: 'Individual messages within conversations',
      fields: [
        { name: 'id', type: 'number', description: 'Unique message identifier' },
        { name: 'conversationId', type: 'number', description: 'Parent conversation' },
        { name: 'content', type: 'string', description: 'Message text content' },
        { name: 'messageType', type: 'string', description: 'Type: incoming, outgoing, activity' },
        { name: 'senderType', type: 'string', description: 'Sender type: contact, user' },
        { name: 'senderId', type: 'number', description: 'Sender identifier' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
    {
      name: 'contacts',
      description: 'Customer contacts who interact via messaging',
      fields: [
        { name: 'id', type: 'number', description: 'Unique contact identifier' },
        { name: 'name', type: 'string', description: 'Full name' },
        { name: 'email', type: 'string', description: 'Email address' },
        { name: 'phone', type: 'string', description: 'Phone number' },
        { name: 'identifier', type: 'string', description: 'External identifier' },
        { name: 'lastActivityAt', type: 'datetime', description: 'Last activity timestamp' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
  ],
};

/**
 * Maps entity names to Chatwoot API paths.
 * Chatwoot uses account-scoped API paths.
 */
const ENTITY_API_MAP: Record<string, string> = {
  conversations: '/api/v1/conversations',
  messages: '/api/v1/conversations', // messages are nested under conversations
  contacts: '/api/v1/contacts',
};

export class ChatwootConnector extends BaseConnector {
  constructor(config: ConnectorConfig) {
    super(config);
  }

  /**
   * Returns the Chatwoot data schema.
   */
  async getSchema(): Promise<ConnectorSchema> {
    return CHATWOOT_SCHEMA;
  }

  /**
   * Queries Chatwoot API for records.
   */
  async query(params: QueryParams): Promise<QueryResult> {
    const apiPath = ENTITY_API_MAP[params.entity];
    if (!apiPath) {
      throw new Error(`Unknown entity: ${params.entity}. Available: ${Object.keys(ENTITY_API_MAP).join(', ')}`);
    }

    // Build query string
    const queryParts: string[] = [];
    const page = params.offset && params.limit ? Math.floor(params.offset / params.limit) + 1 : 1;
    queryParts.push(`page=${page}`);

    if (params.filters) {
      // Chatwoot uses specific filter params
      if (params.filters.status) {
        queryParts.push(`status=${encodeURIComponent(String(params.filters.status))}`);
      }
      if (params.filters.assigneeId) {
        queryParts.push(`assignee_type=assigned`);
      }
      if (params.filters.inboxId) {
        queryParts.push(`inbox_id=${encodeURIComponent(String(params.filters.inboxId))}`);
      }
    }

    // Handle messages as a nested resource
    if (params.entity === 'messages' && params.filters?.conversationId) {
      const conversationId = params.filters.conversationId;
      const response = await this.makeRequest(
        'GET',
        `${apiPath}/${conversationId}/messages`
      ) as { payload: Array<Record<string, unknown>> };

      const messages = response.payload || [];
      const limited = params.limit ? messages.slice(0, params.limit) : messages;

      return {
        data: limited,
        total: messages.length,
        hasMore: limited.length < messages.length,
      };
    }

    const queryString = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const response = await this.makeRequest('GET', `${apiPath}${queryString}`) as {
      data: { payload: Array<Record<string, unknown>>; meta?: { allCount?: number } };
    };

    const payload = response.data?.payload || [];
    const total = response.data?.meta?.allCount || payload.length;
    const limit = params.limit || 25;

    return {
      data: payload,
      total,
      hasMore: page * limit < total,
    };
  }

  /**
   * Fetches recent events from Chatwoot's activity.
   * Uses conversations sorted by last_activity_at to determine recent activity.
   */
  async getRecentEvents(since: Date): Promise<ConnectorEvent[]> {
    // Chatwoot doesn't have a dedicated activity endpoint,
    // so we fetch recently active conversations as events
    const response = await this.makeRequest(
      'GET',
      `/api/v1/conversations?status=all&page=1`
    ) as { data: { payload: Array<Record<string, unknown>> } };

    const conversations = response.data?.payload || [];

    // Filter to conversations with activity since the given timestamp
    const sinceMs = since.getTime();
    const recentConversations = conversations.filter((conv) => {
      const activityAt = conv.last_activity_at
        ? new Date(String(conv.last_activity_at)).getTime()
        : 0;
      return activityAt >= sinceMs;
    });

    return recentConversations.map((conv) => ({
      id: String(conv.id || ''),
      type: 'conversation_activity',
      entity: 'conversations',
      timestamp: String(conv.last_activity_at || since.toISOString()),
      data: conv,
    }));
  }
}
