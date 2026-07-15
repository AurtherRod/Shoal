import { query } from '../config/database';
import { ValidationError, ConflictError, NotFoundError, ForbiddenError } from '../utils/errors';
import { createSchema, createRole, dropSchema, revokeRole } from './databaseService';

/**
 * Slug validation regex: 3-63 chars, lowercase alphanumeric and hyphens,
 * must not start or end with a hyphen.
 */
const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/;

interface WorkspaceResult {
  id: string;
  slug: string;
  created_at: string;
}

/**
 * Validates the workspace slug format.
 * Must be 3-63 characters, lowercase alphanumeric and hyphens,
 * cannot start or end with a hyphen.
 */
function validateSlug(slug: string): void {
  if (!slug || typeof slug !== 'string') {
    throw new ValidationError('Slug is required', { field: 'slug' });
  }

  if (slug.length < 3 || slug.length > 63) {
    throw new ValidationError('Slug must be between 3 and 63 characters', { field: 'slug' });
  }

  if (!SLUG_REGEX.test(slug)) {
    throw new ValidationError(
      'Slug must contain only lowercase alphanumeric characters and hyphens, and cannot start or end with a hyphen',
      { field: 'slug' }
    );
  }
}

/**
 * Creates a new workspace for the given user.
 *
 * Steps:
 * 1. Validate slug format
 * 2. Check user doesn't already have a workspace (one-per-user limit)
 * 3. Check slug uniqueness
 * 4. Insert workspace record
 * 5. Create PostgreSQL schema (ws_{slug})
 * 6. Create dedicated PostgreSQL role with schema-only privileges
 *
 * On failure at any step, compensating rollback undoes all prior steps.
 */
export async function createWorkspace(userId: string, slug: string): Promise<WorkspaceResult> {
  // Step 1: Validate slug
  validateSlug(slug);

  // Step 2: Enforce one-workspace-per-user limit
  const existingWorkspace = await query('SELECT id FROM workspaces WHERE user_id = $1', [userId]);
  if (existingWorkspace.rows.length > 0) {
    throw new ConflictError('User already has a workspace', { field: 'user_id' });
  }

  // Step 3: Check slug uniqueness
  const existingSlug = await query('SELECT id FROM workspaces WHERE slug = $1', [slug]);
  if (existingSlug.rows.length > 0) {
    throw new ConflictError('Workspace slug already taken', { field: 'slug' });
  }

  const schemaName = `ws_${slug.replace(/-/g, '_')}`;
  const roleName = `role_ws_${slug.replace(/-/g, '_')}`;

  // Track which steps have completed for rollback
  let recordInserted = false;
  let schemaCreated = false;
  let roleCreated = false;
  let workspaceId: string | null = null;

  try {
    // Step 4: Insert workspace record
    const insertResult = await query(
      `INSERT INTO workspaces (user_id, slug, db_schema_name, db_role_name, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING id, slug, created_at`,
      [userId, slug, schemaName, roleName]
    );
    recordInserted = true;
    workspaceId = insertResult.rows[0].id;

    // Step 5: Create PostgreSQL schema
    await createSchema(schemaName);
    schemaCreated = true;

    // Step 6: Create dedicated role with schema-only privileges
    await createRole(roleName, schemaName);
    roleCreated = true;

    return {
      id: insertResult.rows[0].id,
      slug: insertResult.rows[0].slug,
      created_at: insertResult.rows[0].created_at,
    };
  } catch (error) {
    // Compensating rollback: undo all completed steps in reverse order
    if (roleCreated) {
      try {
        await revokeRole(roleName);
      } catch (rollbackErr) {
        console.error('Rollback: failed to revoke role', roleName, rollbackErr);
      }
    }

    if (schemaCreated) {
      try {
        await dropSchema(schemaName);
      } catch (rollbackErr) {
        console.error('Rollback: failed to drop schema', schemaName, rollbackErr);
      }
    }

    if (recordInserted && workspaceId) {
      try {
        await query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);
      } catch (rollbackErr) {
        console.error('Rollback: failed to delete workspace record', workspaceId, rollbackErr);
      }
    }

    // Re-throw the original error
    throw error;
  }
}

interface WorkspaceDetails {
  id: string;
  slug: string;
  db_schema_name: string;
  created_at: string;
}

/**
 * Retrieves the workspace for a given user (one workspace per user).
 * Returns null if the user has no workspace.
 */
export async function getWorkspaceByUserId(userId: string): Promise<WorkspaceDetails | null> {
  const result = await query(
    'SELECT id, slug, db_schema_name, created_at FROM workspaces WHERE user_id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  const workspace = result.rows[0];
  return {
    id: workspace.id,
    slug: workspace.slug,
    db_schema_name: workspace.db_schema_name,
    created_at: workspace.created_at,
  };
}

/**
 * Retrieves a workspace by ID, verifying ownership by the requesting user.
 * Throws NotFoundError if workspace doesn't exist.
 * Throws ForbiddenError if the requesting user doesn't own the workspace.
 */
export async function getWorkspaceById(workspaceId: string, userId: string): Promise<WorkspaceDetails> {
  const result = await query(
    'SELECT id, user_id, slug, db_schema_name, created_at FROM workspaces WHERE id = $1',
    [workspaceId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Workspace not found');
  }

  const workspace = result.rows[0];

  if (workspace.user_id !== userId) {
    throw new ForbiddenError('Access denied');
  }

  return {
    id: workspace.id,
    slug: workspace.slug,
    db_schema_name: workspace.db_schema_name,
    created_at: workspace.created_at,
  };
}
