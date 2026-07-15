/**
 * Base Connector Interface
 *
 * Defines the standardized contract that all App_Connectors must implement.
 * Connectors normalize app-specific APIs into a unified format that the
 * Shoal_Agent can use to query data across a user's deployed apps.
 */

/**
 * Represents a field/column in an app's data schema.
 */
export interface SchemaField {
  name: string;
  type: string;
  description?: string;
}

/**
 * Represents a data entity (table/collection) exposed by an app connector.
 */
export interface SchemaEntity {
  name: string;
  description: string;
  fields: SchemaField[];
}

/**
 * The full schema description returned by a connector.
 */
export interface ConnectorSchema {
  appName: string;
  version: string;
  entities: SchemaEntity[];
}

/**
 * Parameters for querying data through a connector.
 */
export interface QueryParams {
  entity: string;
  filters?: Record<string, unknown>;
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
}

/**
 * A single query result record.
 */
export interface QueryResult {
  data: Record<string, unknown>[];
  total: number;
  hasMore: boolean;
}

/**
 * A single event from a connector's recent activity stream.
 */
export interface ConnectorEvent {
  id: string;
  type: string;
  entity: string;
  timestamp: string;
  data: Record<string, unknown>;
}

/**
 * Configuration needed to initialize a connector.
 */
export interface ConnectorConfig {
  baseUrl: string;
  credentials: Record<string, unknown>;
  workspaceId: string;
  appInstanceId: string;
}

/**
 * Base interface for all App_Connectors.
 *
 * Each connector implementation (Twenty, Chatwoot, etc.) must implement these methods
 * to provide a uniform way for the Shoal_Agent to interact with the app's API.
 */
export interface AppConnector {
  /**
   * Returns the data schema/structure the app exposes.
   * Used by the agent to understand what data is available for querying.
   */
  getSchema(): Promise<ConnectorSchema>;

  /**
   * Executes a query against the app's API.
   * Allows the agent to fetch specific data based on entity, filters, and pagination.
   */
  query(params: QueryParams): Promise<QueryResult>;

  /**
   * Fetches recent events/activity since a given timestamp.
   * Used by the agent to get recent changes and activity for context injection.
   */
  getRecentEvents(since: Date): Promise<ConnectorEvent[]>;
}

/**
 * Abstract base class providing common connector functionality.
 * Concrete connectors should extend this class.
 */
export abstract class BaseConnector implements AppConnector {
  protected config: ConnectorConfig;

  constructor(config: ConnectorConfig) {
    this.config = config;
  }

  abstract getSchema(): Promise<ConnectorSchema>;
  abstract query(params: QueryParams): Promise<QueryResult>;
  abstract getRecentEvents(since: Date): Promise<ConnectorEvent[]>;

  /**
   * Makes an HTTP request to the connected app's API.
   * Handles authentication and error responses.
   */
  protected async makeRequest(
    method: string,
    path: string,
    body?: unknown
  ): Promise<unknown> {
    const url = `${this.config.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    // Add auth header based on credentials
    if (this.config.credentials.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.credentials.apiKey}`;
    } else if (this.config.credentials.token) {
      headers['Authorization'] = `Token ${this.config.credentials.token}`;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(
        `Connector request failed: ${response.status} ${response.statusText} for ${method} ${path}`
      );
    }

    return response.json();
  }
}
