import { query } from '../config/database';
import { env } from '../config/env';
import {
  ValidationError,
  ConflictError,
  DeploymentTimeoutError,
  DeploymentFailedError,
} from '../utils/errors';
import { preDeploymentCheck, allocate } from './memoryService';
import { createService, removeService, getServiceStatus, CreateServiceConfig } from './orchestratorService';
import { createAppTables, dropAppTables } from './databaseService';

/**
 * App Deployment Service
 *
 * Orchestrates the full lifecycle of deploying an app into a user's workspace:
 * 1. Validate app exists in catalog
 * 2. Check no duplicate deployment in workspace
 * 3. Check memory budget
 * 4. Insert AppInstance record (status: "deploying")
 * 5. Create app tables in workspace schema
 * 6. Create Docker Swarm service
 * 7. Poll service status (max 120s)
 * 8. On success: update status, register connector, return URL
 * 9. On failure: rollback all
 */

const POLL_INTERVAL_MS = 2000;
const POLL_MAX_ITERATIONS = 60; // 60 * 2s = 120s

export interface DeploymentResult {
  id: string;
  app_name: string;
  status: string;
  subdomain_url: string;
  memory_limit_mb: number;
  deployed_at: string;
}

interface CatalogEntryRow {
  app_name: string;
  memory_mb: number;
  docker_image: string;
  image_tag: string;
  default_env: Record<string, string> | null;
}

/**
 * Utility to sleep for a given number of milliseconds.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Deploys an app into a workspace.
 *
 * @param workspaceId - The workspace UUID
 * @param appName - The app name from the catalog (e.g., "twenty", "chatwoot")
 * @returns DeploymentResult with instance details and subdomain URL
 */
export async function deployApp(workspaceId: string, appName: string): Promise<DeploymentResult> {
  // Step 1: Validate app exists in catalog
  const catalogResult = await query(
    'SELECT app_name, memory_mb, docker_image, image_tag, default_env FROM app_catalog WHERE app_name = $1',
    [appName.toLowerCase()]
  );

  if (catalogResult.rows.length === 0) {
    throw new ValidationError(`App "${appName}" is not in the catalog`, { field: 'app_name', value: appName });
  }

  const catalogEntry: CatalogEntryRow = catalogResult.rows[0];

  // Step 2: Check no duplicate deployment in workspace
  const duplicateResult = await query(
    `SELECT id FROM app_instances WHERE workspace_id = $1 AND app_name = $2 AND status != 'stopped'`,
    [workspaceId, catalogEntry.app_name]
  );

  if (duplicateResult.rows.length > 0) {
    throw new ConflictError(
      `App "${catalogEntry.app_name}" is already deployed in this workspace`,
      { field: 'app_name', value: catalogEntry.app_name }
    );
  }

  // Step 3: Check memory budget (throws ResourceExhaustedError if insufficient)
  await preDeploymentCheck(catalogEntry.memory_mb);

  // Fetch workspace details for schema name and slug
  const workspaceResult = await query(
    'SELECT slug, db_schema_name, db_role_name FROM workspaces WHERE id = $1',
    [workspaceId]
  );

  if (workspaceResult.rows.length === 0) {
    throw new ValidationError('Workspace not found', { field: 'workspace_id', value: workspaceId });
  }

  const workspace = workspaceResult.rows[0];
  const volumePath = `/var/lib/shoal/volumes/${workspaceId}/${catalogEntry.app_name}`;

  // Compute the subdomain URL based on environment
  let subdomainUrl: string;
  let localPort: number | null = null;

  if (env.NODE_ENV === 'development') {
    // Dev mode: assign a local port and use http://localhost:<port>
    const portResult = await query(
      `SELECT COALESCE(MAX(local_port), 5679) + 1 AS next_port FROM app_instances WHERE local_port IS NOT NULL`
    );
    localPort = parseInt(portResult.rows[0].next_port, 10) || 5680;
    subdomainUrl = `http://localhost:${localPort}`;
  } else {
    subdomainUrl = `https://${catalogEntry.app_name}-${workspace.slug}.${env.DOMAIN}`;
  }

  // Track rollback state
  let instanceId: string | null = null;
  let tablesCreated = false;
  let serviceId: string | null = null;

  try {
    // Step 4: Insert AppInstance record with status "deploying"
    const insertResult = await query(
      `INSERT INTO app_instances (workspace_id, app_name, status, subdomain_url, memory_limit_mb, volume_path, local_port, updated_at)
       VALUES ($1, $2, 'deploying', $3, $4, $5, $6, NOW())
       RETURNING id`,
      [workspaceId, catalogEntry.app_name, subdomainUrl, catalogEntry.memory_mb, volumePath, localPort]
    );
    instanceId = insertResult.rows[0].id as string;

    // Allocate memory in tracking
    await allocate(instanceId!, catalogEntry.memory_mb);

    // Step 5: Create app tables in workspace schema
    await createAppTables(workspace.db_schema_name, catalogEntry.app_name);
    tablesCreated = true;

    // Step 6: Create Docker Swarm service
    const serviceName = `${catalogEntry.app_name}-${workspace.slug}`;
    const traefikHost = `${catalogEntry.app_name}-${workspace.slug}.${env.DOMAIN}`;

    // DEV MODE: Use plain docker run instead of Swarm for local development
    if (env.NODE_ENV === 'development') {
      const Docker = (await import('dockerode')).default;
      const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });

      // Determine the container's internal port (app-specific defaults)
      const appPorts: Record<string, number> = {
        n8n: 5678,
        twenty: 3000,
        chatwoot: 3000,
        nocodb: 8080,
        'uptime-kuma': 3001,
        plausible: 8000,
        gitea: 3000,
        minio: 9001,
        ghost: 2368,
        metabase: 3000,
        'cal-com': 3000,
        portainer: 9000,
        appsmith: 80,
        baserow: 80,
        directus: 8055,
        tooljet: 80,
        typebot: 3000,
        outline: 3000,
        documenso: 3000,
        formbricks: 3000,
        listmonk: 9000,
        excalidraw: 80,
        'stirling-pdf': 8080,
        wikijs: 3000,
        heimdall: 80,
        freshrss: 80,
        changedetection: 5000,
        duplicati: 8200,
        vaultwarden: 80,
        jellyfin: 8096,
        linkding: 9090,
        'code-server': 8443,
        nextcloud: 80,
        wordpress: 80,
        filebrowser: 80,
        trilium: 8080,
        drawio: 8080,
        homepage: 3000,
        'it-tools': 80,
      };
      const containerPort = appPorts[catalogEntry.app_name] || 3000;

      // Pull the image
      try {
        await new Promise<void>((resolve, reject) => {
          docker.pull(`${catalogEntry.docker_image}:${catalogEntry.image_tag}`, (err: Error | null, stream: NodeJS.ReadableStream) => {
            if (err) return reject(err);
            docker.modem.followProgress(stream, (pullErr: Error | null) => {
              if (pullErr) return reject(pullErr);
              resolve();
            });
          });
        });
      } catch (pullErr) {
        // Image might already exist locally
        console.log(`[Dev Deploy] Pull warning for ${catalogEntry.docker_image}: ${pullErr}`);
      }

      // Create and start container
      // App-specific environment variables for local development
      const appEnvVars: Record<string, string[]> = {
        n8n: [
          `NODE_OPTIONS=--max-old-space-size=${Math.floor(catalogEntry.memory_mb * 0.8)}`,
          'N8N_RUNNERS_ENABLED=false',
          'GENERIC_TIMEZONE=UTC',
          // n8n derives webhook/editor URLs from these; without them it advertises
          // its in-container port (5678) rather than the mapped host port.
          'N8N_HOST=localhost',
          'N8N_PROTOCOL=http',
          `N8N_EDITOR_BASE_URL=http://localhost:${localPort}/`,
          `WEBHOOK_URL=http://localhost:${localPort}/`,
          'N8N_SECURE_COOKIE=false',
        ],
        ghost: [
          'database__client=sqlite3',
          'database__connection__filename=/var/lib/ghost/content/data/ghost.db',
          `url=http://localhost:${localPort}`,
          'NODE_ENV=development',
        ],
        nocodb: [
          'NC_DB=sqlite3:///usr/src/app/data/nocodb.db',
          'NC_DB_JSON_FILE=/usr/src/app/data/nc.db',
          'NC_MINIMAL_DBS=true',
          'NODE_OPTIONS=--max-old-space-size=768',
        ],
        metabase: [
          'MB_DB_TYPE=h2',
          'JAVA_OPTS=-Xmx512m',
        ],
        gitea: [
          'GITEA__database__DB_TYPE=sqlite3',
          'GITEA__database__PATH=/data/gitea/gitea.db',
        ],
        minio: [
          'MINIO_ROOT_USER=minioadmin',
          'MINIO_ROOT_PASSWORD=minioadmin',
        ],
        plausible: [
          'DATABASE_URL=sqlite:///data/plausible.db',
          'SECRET_KEY_BASE=a_very_long_secret_key_for_dev_only_1234567890abcdef',
          'BASE_URL=http://localhost:' + localPort,
        ],
        'uptime-kuma': [],
        portainer: [],
        appsmith: [],
        baserow: [
          'BASEROW_PUBLIC_URL=http://localhost:' + localPort,
        ],
        directus: [
          'DB_CLIENT=sqlite3',
          'DB_FILENAME=/directus/database/data.db',
          'SECRET=dev-directus-secret-key-1234567890',
          'ADMIN_EMAIL=admin@example.com',
          'ADMIN_PASSWORD=admin123',
        ],
        tooljet: [
          'TOOLJET_HOST=http://localhost:' + localPort,
          'LOCKBOX_MASTER_KEY=0000000000000000000000000000000000000000000000000000000000000000',
          'SECRET_KEY_BASE=0000000000000000000000000000000000000000000000000000000000000000',
        ],
        typebot: [],
        outline: [
          'DATABASE_URL=sqlite:///data/outline.db',
          'SECRET_KEY=dev-outline-secret-key-12345678901234567890',
          'UTILS_SECRET=dev-outline-utils-secret-1234567890123456',
          `URL=http://localhost:${localPort}`,
        ],
        documenso: [
          'NEXTAUTH_SECRET=dev-documenso-secret',
          `NEXTAUTH_URL=http://localhost:${localPort}`,
        ],
        formbricks: [
          `WEBAPP_URL=http://localhost:${localPort}`,
          'NEXTAUTH_SECRET=dev-formbricks-secret-key-1234567890',
          'ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000',
        ],
        listmonk: [
          'LISTMONK_app__address=0.0.0.0:9000',
        ],
        excalidraw: [],
        'stirling-pdf': [],
        wikijs: [
          'DB_TYPE=sqlite',
          'DB_FILEPATH=/wiki/data/wiki.sqlite',
        ],
        heimdall: [
          'PUID=1000',
          'PGID=1000',
        ],
        freshrss: [
          'CRON_MIN=1,31',
        ],
        changedetection: [],
        duplicati: [
          'PUID=1000',
          'PGID=1000',
        ],
        vaultwarden: [
          'ROCKET_PORT=80',
          'I_REALLY_WANT_VOLATILE_STORAGE=true',
        ],
        jellyfin: [],
        linkding: [
          'LD_SUPERUSER_NAME=admin',
          'LD_SUPERUSER_PASSWORD=admin123',
        ],
        'code-server': [
          'PUID=1000',
          'PGID=1000',
          'PASSWORD=admin123',
        ],
        nextcloud: [],
        wordpress: [
          'WORDPRESS_DB_HOST=placeholder',
          'WORDPRESS_DB_NAME=wordpress',
        ],
        filebrowser: [],
        trilium: [],
        drawio: [],
        homepage: [
          'HOMEPAGE_ALLOWED_HOSTS=localhost',
        ],
        'it-tools': [],
        'cal-com': [
          'DATABASE_URL=postgresql://shoal:password@host.docker.internal:5432/shoalai',
          'NEXTAUTH_SECRET=dev-secret-for-calcom',
          `NEXT_PUBLIC_WEBAPP_URL=http://localhost:${localPort}`,
        ],
        twenty: [
          'SIGN_IN_PREFILLED=true',
          'DEFAULT_WORKSPACE_LOGO=',
        ],
        chatwoot: [
          'SECRET_KEY_BASE=dev_secret_key_base_for_chatwoot_1234567890abcdef',
          'RAILS_ENV=development',
        ],
      };

      const envVars = [
        `APP_NAME=${catalogEntry.app_name}`,
        `WORKSPACE_ID=${workspaceId}`,
        ...(appEnvVars[catalogEntry.app_name] || []),
      ];

      // Special command overrides for some apps
      const appCommands: Record<string, string[]> = {
        minio: ['server', '/data', '--console-address', ':9001'],
      };

      // App-specific volume binds (e.g., Portainer needs Docker socket)
      const appBinds: Record<string, string[]> = {
        portainer: ['/var/run/docker.sock:/var/run/docker.sock'],
      };

      const container = await docker.createContainer({
        Image: `${catalogEntry.docker_image}:${catalogEntry.image_tag}`,
        name: serviceName,
        Env: envVars,
        ...(appCommands[catalogEntry.app_name] ? { Cmd: appCommands[catalogEntry.app_name] } : {}),
        HostConfig: {
          PortBindings: {
            [`${containerPort}/tcp`]: [{ HostPort: String(localPort) }],
          },
          Memory: catalogEntry.memory_mb * 1024 * 1024,
          MemorySwap: catalogEntry.memory_mb * 2 * 1024 * 1024,
          Binds: appBinds[catalogEntry.app_name] || [],
        },
        ExposedPorts: {
          [`${containerPort}/tcp`]: {},
        },
      });

      await container.start();
      const containerInfo = await container.inspect();
      const containerId = containerInfo.Id;

      // Update the instance record with container ID and running status
      await query(
        `UPDATE app_instances SET swarm_service_id = $1, status = 'running', deployed_at = NOW(), updated_at = NOW() WHERE id = $2`,
        [containerId.substring(0, 12), instanceId]
      );

      // Register connector
      await query(
        `INSERT INTO app_connectors (workspace_id, app_instance_id, connector_type, credentials, base_url, status, registered_at)
         VALUES ($1, $2, $3, $4, $5, 'active', NOW())`,
        [workspaceId, instanceId, catalogEntry.app_name, JSON.stringify({ internal: true }), subdomainUrl]
      );

      const finalResult = await query(
        `SELECT id, app_name, status, subdomain_url, memory_limit_mb, deployed_at FROM app_instances WHERE id = $1`,
        [instanceId]
      );
      const row = finalResult.rows[0];
      return {
        id: row.id,
        app_name: row.app_name,
        status: row.status,
        subdomain_url: row.subdomain_url,
        memory_limit_mb: row.memory_limit_mb,
        deployed_at: row.deployed_at,
      };
    }

    const serviceConfig: CreateServiceConfig = {
      serviceName,
      image: `${catalogEntry.docker_image}:${catalogEntry.image_tag}`,
      memoryLimitMb: catalogEntry.memory_mb,
      volumePath,
      containerVolumePath: `/var/lib/shoal/volumes/${workspaceId}/${catalogEntry.app_name}`,
      traefikHost,
      envVars: {
        DATABASE_URL: `postgresql://${workspace.db_role_name}@localhost:5432/${env.DATABASE_URL.split('/').pop() || 'shoalai'}?schema=${workspace.db_schema_name}`,
        APP_NAME: catalogEntry.app_name,
        WORKSPACE_ID: workspaceId,
        ...(catalogEntry.default_env || {}),
      },
    };

    serviceId = await createService(serviceConfig);

    // Update record with swarm_service_id
    await query(
      'UPDATE app_instances SET swarm_service_id = $1, updated_at = NOW() WHERE id = $2',
      [serviceId, instanceId]
    );

    // Step 7: Poll service status (max 120s)
    let running = false;
    for (let i = 0; i < POLL_MAX_ITERATIONS; i++) {
      await sleep(POLL_INTERVAL_MS);

      const status = await getServiceStatus(serviceId);

      if (status.state === 'running') {
        running = true;
        break;
      }

      if (status.state === 'error') {
        throw new DeploymentFailedError(
          `App "${catalogEntry.app_name}" failed to start`,
          { serviceId, app_name: catalogEntry.app_name }
        );
      }
    }

    if (!running) {
      // Timeout - remove service and rollback
      throw new DeploymentTimeoutError(
        `Deployment of "${catalogEntry.app_name}" did not complete within 120 seconds`,
        { serviceId, app_name: catalogEntry.app_name }
      );
    }

    // Step 8: Success - update status to "running"
    const updateResult = await query(
      `UPDATE app_instances SET status = 'running', deployed_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING id, app_name, status, subdomain_url, memory_limit_mb, deployed_at`,
      [instanceId]
    );

    // Register App_Connector
    await query(
      `INSERT INTO app_connectors (workspace_id, app_instance_id, connector_type, credentials, base_url, status, registered_at)
       VALUES ($1, $2, $3, $4, $5, 'active', NOW())`,
      [
        workspaceId,
        instanceId,
        catalogEntry.app_name,
        JSON.stringify({ internal: true }),
        `http://${serviceName}:3000`,
      ]
    );

    const row = updateResult.rows[0];
    return {
      id: row.id,
      app_name: row.app_name,
      status: row.status,
      subdomain_url: row.subdomain_url,
      memory_limit_mb: row.memory_limit_mb,
      deployed_at: row.deployed_at,
    };
  } catch (error) {
    // Rollback chain
    if (serviceId) {
      try {
        await removeService(serviceId);
      } catch (rollbackErr) {
        console.error('Rollback: failed to remove service', serviceId, rollbackErr);
      }
    }

    if (tablesCreated) {
      try {
        await dropAppTables(workspace.db_schema_name, catalogEntry.app_name);
      } catch (rollbackErr) {
        console.error('Rollback: failed to drop app tables', rollbackErr);
      }
    }

    if (instanceId) {
      try {
        await query('DELETE FROM app_instances WHERE id = $1', [instanceId]);
      } catch (rollbackErr) {
        console.error('Rollback: failed to delete app instance record', instanceId, rollbackErr);
      }
    }

    throw error;
  }
}
