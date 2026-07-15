import { getClient } from '../config/database';
import { DatabaseError, ValidationError } from '../utils/errors';

/**
 * Database isolation service.
 * Manages PostgreSQL schemas and roles for workspace-level tenant isolation.
 */

/**
 * Validates a PostgreSQL identifier (schema or role name).
 * Must start with a letter or underscore, contain only alphanumeric and underscores,
 * and be 1-63 characters.
 */
function validateIdentifier(name: string, type: 'schema' | 'role'): void {
  if (!name || name.length > 63) {
    throw new ValidationError(`Invalid ${type} name`, { field: type, value: name });
  }
  // Must start with letter or underscore, contain only alphanumeric/underscore
  const identifierRegex = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
  if (!identifierRegex.test(name)) {
    throw new ValidationError(`Invalid ${type} name`, { field: type, value: name });
  }
}

/**
 * App table definitions for supported apps.
 */
const APP_TABLES: Record<string, string[]> = {
  twenty: ['twenty_contacts', 'twenty_companies', 'twenty_deals'],
  chatwoot: ['chatwoot_conversations', 'chatwoot_messages', 'chatwoot_contacts'],
  n8n: ['n8n_workflows', 'n8n_executions', 'n8n_credentials'],
  nocodb: ['nocodb_metadata'],
  portainer: ['portainer_settings'],
  'uptime-kuma': ['uptime_monitors', 'uptime_heartbeats'],
  plausible: ['plausible_events', 'plausible_sessions'],
  gitea: ['gitea_repos', 'gitea_users'],
  minio: ['minio_buckets'],
  ghost: ['ghost_posts', 'ghost_members'],
  metabase: ['metabase_dashboards', 'metabase_questions'],
  'cal-com': ['calcom_bookings', 'calcom_event_types'],
  appsmith: ['appsmith_apps'],
  baserow: ['baserow_tables'],
  directus: ['directus_collections'],
  tooljet: ['tooljet_apps'],
  typebot: ['typebot_bots'],
  outline: ['outline_documents'],
  documenso: ['documenso_documents'],
  formbricks: ['formbricks_surveys'],
  listmonk: ['listmonk_subscribers'],
  excalidraw: ['excalidraw_drawings'],
  'stirling-pdf': ['stirlingpdf_tasks'],
  wikijs: ['wikijs_pages'],
  filebrowser: ['filebrowser_files'],
  trilium: ['trilium_notes'],
  drawio: ['drawio_diagrams'],
  homepage: ['homepage_settings'],
  'it-tools': ['ittools_settings'],
  heimdall: ['heimdall_items'],
  freshrss: ['freshrss_feeds'],
  changedetection: ['changedetection_watches'],
  duplicati: ['duplicati_backups'],
  vaultwarden: ['vaultwarden_ciphers'],
  jellyfin: ['jellyfin_media'],
  linkding: ['linkding_bookmarks'],
  'code-server': ['codeserver_settings'],
  nextcloud: ['nextcloud_files'],
  wordpress: ['wordpress_posts'],
};

/**
 * Creates a new PostgreSQL schema for a workspace.
 */
export async function createSchema(schemaName: string): Promise<void> {
  validateIdentifier(schemaName, 'schema');
  const client = await getClient();
  try {
    await client.query(`CREATE SCHEMA "${schemaName}"`);
  } catch (err) {
    throw new DatabaseError(`Failed to create schema: ${schemaName}`, {
      schema: schemaName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}

/**
 * Creates a dedicated PostgreSQL role with privileges restricted to the given schema.
 * The role has a connection limit of 10.
 */
export async function createRole(roleName: string, schemaName: string): Promise<void> {
  validateIdentifier(roleName, 'role');
  validateIdentifier(schemaName, 'schema');
  const client = await getClient();
  try {
    // Create the role with a connection limit
    await client.query(`CREATE ROLE "${roleName}" LOGIN CONNECTION LIMIT 10`);
    // Grant usage and create on the schema
    await client.query(`GRANT USAGE, CREATE ON SCHEMA "${schemaName}" TO "${roleName}"`);
    // Grant privileges on all current tables in the schema
    await client.query(
      `GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA "${schemaName}" TO "${roleName}"`
    );
    // Grant privileges on future tables in the schema
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA "${schemaName}" GRANT ALL PRIVILEGES ON TABLES TO "${roleName}"`
    );
  } catch (err) {
    throw new DatabaseError(`Failed to create role: ${roleName}`, {
      role: roleName,
      schema: schemaName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}

/**
 * Drops a PostgreSQL schema if it exists (with cascade).
 */
export async function dropSchema(schemaName: string): Promise<void> {
  validateIdentifier(schemaName, 'schema');
  const client = await getClient();
  try {
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  } catch (err) {
    throw new DatabaseError(`Failed to drop schema: ${schemaName}`, {
      schema: schemaName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}

/**
 * Revokes privileges and drops a PostgreSQL role if it exists.
 */
export async function revokeRole(roleName: string): Promise<void> {
  validateIdentifier(roleName, 'role');
  const client = await getClient();
  try {
    await client.query(
      `REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM "${roleName}"`
    );
    await client.query(`DROP ROLE IF EXISTS "${roleName}"`);
  } catch (err) {
    throw new DatabaseError(`Failed to revoke role: ${roleName}`, {
      role: roleName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}

/**
 * Creates app-specific tables within a workspace schema.
 * Uses a transaction to ensure all-or-nothing table creation.
 */
export async function createAppTables(schemaName: string, appName: string): Promise<void> {
  validateIdentifier(schemaName, 'schema');

  const normalizedAppName = appName.toLowerCase();
  const tables = APP_TABLES[normalizedAppName];
  if (!tables) {
    throw new ValidationError(`Unknown app name: ${appName}`, { field: 'appName', value: appName });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    for (const table of tables) {
      await client.query(
        `CREATE TABLE IF NOT EXISTS "${schemaName}"."${table}" (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          data JSONB DEFAULT '{}',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw new DatabaseError(`Failed to create app tables for ${normalizedAppName}`, {
      schema: schemaName,
      app: normalizedAppName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}

/**
 * Drops app-specific tables from a workspace schema.
 */
export async function dropAppTables(schemaName: string, appName: string): Promise<void> {
  validateIdentifier(schemaName, 'schema');

  const normalizedAppName = appName.toLowerCase();
  const tables = APP_TABLES[normalizedAppName];
  if (!tables) {
    throw new ValidationError(`Unknown app name: ${appName}`, { field: 'appName', value: appName });
  }

  const client = await getClient();
  try {
    for (const table of tables) {
      await client.query(`DROP TABLE IF EXISTS "${schemaName}"."${table}" CASCADE`);
    }
  } catch (err) {
    throw new DatabaseError(`Failed to drop app tables for ${normalizedAppName}`, {
      schema: schemaName,
      app: normalizedAppName,
      originalError: (err as Error).message,
    });
  } finally {
    client.release();
  }
}
