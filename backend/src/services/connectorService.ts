/**
 * Connector Service
 *
 * Manages the App_Connector registry. Connectors are registered at deploy time
 * and deregistered at uninstall time. The Shoal_Agent uses this service to
 * discover which connectors are available for a workspace and to instantiate
 * the appropriate connector implementation for data access.
 */

import { query } from '../config/database';
import { NotFoundError, ValidationError } from '../utils/errors';
import { AppConnector, ConnectorConfig } from '../connectors/baseConnector';
import { TwentyConnector } from '../connectors/twentyConnector';
import { ChatwootConnector } from '../connectors/chatwootConnector';

/**
 * Connector record as stored in the database.
 */
export interface ConnectorRecord {
  id: string;
  workspace_id: string;
  app_instance_id: string;
  connector_type: string;
  credentials: Record<string, unknown>;
  base_url: string;
  status: string;
  registered_at: string;
}

/**
 * Map of connector type names to their constructor classes.
 */
const CONNECTOR_FACTORIES: Record<string, new (config: ConnectorConfig) => AppConnector> = {
  twenty: TwentyConnector,
  chatwoot: ChatwootConnector,
};

/**
 * Registers a new App_Connector for a workspace.
 * Called at deploy time when an app instance is successfully started.
 *
 * @param workspaceId - The workspace UUID
 * @param appInstanceId - The app instance UUID
 * @param connectorType - The connector type (e.g., "twenty", "chatwoot")
 * @param credentials - API credentials/tokens for the app
 * @param baseUrl - Internal service URL for the app
 * @returns The created connector record
 */
export async function registerConnector(
  workspaceId: string,
  appInstanceId: string,
  connectorType: string,
  credentials: Record<string, unknown>,
  baseUrl: string
): Promise<ConnectorRecord> {
  if (!workspaceId || !appInstanceId || !connectorType || !baseUrl) {
    throw new ValidationError('Missing required connector fields', {
      workspaceId: !!workspaceId,
      appInstanceId: !!appInstanceId,
      connectorType: !!connectorType,
      baseUrl: !!baseUrl,
    });
  }

  const normalizedType = connectorType.toLowerCase();

  if (!CONNECTOR_FACTORIES[normalizedType]) {
    throw new ValidationError(`Unsupported connector type: ${connectorType}`, {
      field: 'connectorType',
      value: connectorType,
      supported: Object.keys(CONNECTOR_FACTORIES),
    });
  }

  const result = await query(
    `INSERT INTO app_connectors (workspace_id, app_instance_id, connector_type, credentials, base_url, status, registered_at)
     VALUES ($1, $2, $3, $4, $5, 'active', NOW())
     RETURNING id, workspace_id, app_instance_id, connector_type, credentials, base_url, status, registered_at`,
    [workspaceId, appInstanceId, normalizedType, JSON.stringify(credentials), baseUrl]
  );

  return result.rows[0] as ConnectorRecord;
}

/**
 * Deregisters an App_Connector when an app instance is uninstalled.
 * Removes the connector record from the database.
 *
 * @param workspaceId - The workspace UUID
 * @param appInstanceId - The app instance UUID
 */
export async function deregisterConnector(
  workspaceId: string,
  appInstanceId: string
): Promise<void> {
  const result = await query(
    `DELETE FROM app_connectors WHERE workspace_id = $1 AND app_instance_id = $2`,
    [workspaceId, appInstanceId]
  );

  if (result.rowCount === 0) {
    throw new NotFoundError('Connector not found for the given workspace and app instance');
  }
}

/**
 * Returns all active connectors for a workspace.
 * Used by the Shoal_Agent to determine which apps are available for querying.
 *
 * @param workspaceId - The workspace UUID
 * @returns Array of active connector records
 */
export async function getWorkspaceConnectors(workspaceId: string): Promise<ConnectorRecord[]> {
  const result = await query(
    `SELECT id, workspace_id, app_instance_id, connector_type, credentials, base_url, status, registered_at
     FROM app_connectors
     WHERE workspace_id = $1 AND status = 'active'`,
    [workspaceId]
  );

  return result.rows as ConnectorRecord[];
}

/**
 * Creates a connector instance for a given connector record.
 * Instantiates the appropriate connector class based on the connector_type.
 *
 * @param record - The connector record from the database
 * @returns An initialized AppConnector instance
 */
export function createConnectorInstance(record: ConnectorRecord): AppConnector {
  const ConnectorClass = CONNECTOR_FACTORIES[record.connector_type];
  if (!ConnectorClass) {
    throw new ValidationError(`Unsupported connector type: ${record.connector_type}`, {
      field: 'connector_type',
      value: record.connector_type,
    });
  }

  const config: ConnectorConfig = {
    baseUrl: record.base_url,
    credentials: record.credentials,
    workspaceId: record.workspace_id,
    appInstanceId: record.app_instance_id,
  };

  return new ConnectorClass(config);
}
