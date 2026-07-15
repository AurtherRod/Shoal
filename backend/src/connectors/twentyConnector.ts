/**
 * Twenty CRM Connector
 *
 * Implements the AppConnector interface for Twenty CRM.
 * Twenty CRM exposes a REST API for managing contacts, companies, and deals.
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
 * Twenty CRM schema definition.
 * Describes the entities and fields available through this connector.
 */
const TWENTY_SCHEMA: ConnectorSchema = {
  appName: 'twenty',
  version: '1.0.0',
  entities: [
    {
      name: 'contacts',
      description: 'People and individuals in the CRM',
      fields: [
        { name: 'id', type: 'uuid', description: 'Unique contact identifier' },
        { name: 'firstName', type: 'string', description: 'First name' },
        { name: 'lastName', type: 'string', description: 'Last name' },
        { name: 'email', type: 'string', description: 'Email address' },
        { name: 'phone', type: 'string', description: 'Phone number' },
        { name: 'company', type: 'string', description: 'Associated company name' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
    {
      name: 'companies',
      description: 'Organizations and businesses in the CRM',
      fields: [
        { name: 'id', type: 'uuid', description: 'Unique company identifier' },
        { name: 'name', type: 'string', description: 'Company name' },
        { name: 'domain', type: 'string', description: 'Company website domain' },
        { name: 'industry', type: 'string', description: 'Industry sector' },
        { name: 'employees', type: 'number', description: 'Employee count' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
    {
      name: 'deals',
      description: 'Sales opportunities and pipeline deals',
      fields: [
        { name: 'id', type: 'uuid', description: 'Unique deal identifier' },
        { name: 'name', type: 'string', description: 'Deal name' },
        { name: 'amount', type: 'number', description: 'Deal value' },
        { name: 'stage', type: 'string', description: 'Pipeline stage' },
        { name: 'probability', type: 'number', description: 'Close probability (0-100)' },
        { name: 'contactId', type: 'uuid', description: 'Associated contact' },
        { name: 'companyId', type: 'uuid', description: 'Associated company' },
        { name: 'closeDate', type: 'datetime', description: 'Expected close date' },
        { name: 'createdAt', type: 'datetime', description: 'Creation timestamp' },
      ],
    },
  ],
};

/**
 * Maps entity names to Twenty CRM API paths.
 */
const ENTITY_API_MAP: Record<string, string> = {
  contacts: '/api/people',
  companies: '/api/companies',
  deals: '/api/opportunities',
};

export class TwentyConnector extends BaseConnector {
  constructor(config: ConnectorConfig) {
    super(config);
  }

  /**
   * Returns the Twenty CRM data schema.
   */
  async getSchema(): Promise<ConnectorSchema> {
    return TWENTY_SCHEMA;
  }

  /**
   * Queries Twenty CRM API for records.
   */
  async query(params: QueryParams): Promise<QueryResult> {
    const apiPath = ENTITY_API_MAP[params.entity];
    if (!apiPath) {
      throw new Error(`Unknown entity: ${params.entity}. Available: ${Object.keys(ENTITY_API_MAP).join(', ')}`);
    }

    // Build query string
    const queryParts: string[] = [];
    if (params.limit) {
      queryParts.push(`limit=${params.limit}`);
    }
    if (params.offset) {
      queryParts.push(`offset=${params.offset}`);
    }
    if (params.orderBy) {
      queryParts.push(`orderBy=${params.orderBy}`);
      queryParts.push(`order=${params.orderDirection || 'asc'}`);
    }
    if (params.filters) {
      for (const [key, value] of Object.entries(params.filters)) {
        queryParts.push(`filter[${key}]=${encodeURIComponent(String(value))}`);
      }
    }

    const queryString = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const response = await this.makeRequest('GET', `${apiPath}${queryString}`) as {
      data: Record<string, unknown>[];
      totalCount?: number;
    };

    const data = response.data || [];
    const total = response.totalCount || data.length;
    const limit = params.limit || 20;

    return {
      data,
      total,
      hasMore: (params.offset || 0) + data.length < total,
    };
  }

  /**
   * Fetches recent events from Twenty CRM's activity log.
   */
  async getRecentEvents(since: Date): Promise<ConnectorEvent[]> {
    const sinceIso = since.toISOString();
    const response = await this.makeRequest(
      'GET',
      `/api/activities?filter[createdAt][gte]=${encodeURIComponent(sinceIso)}&limit=50`
    ) as { data: Array<Record<string, unknown>> };

    const activities = response.data || [];

    return activities.map((activity) => ({
      id: String(activity.id || ''),
      type: String(activity.type || 'unknown'),
      entity: String(activity.targetEntity || 'unknown'),
      timestamp: String(activity.createdAt || sinceIso),
      data: activity,
    }));
  }
}
