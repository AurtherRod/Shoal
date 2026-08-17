/**
 * Activity Logger — records user actions to the activity_log table.
 * Used by the admin Logs & Audit page for a unified activity feed.
 */

import { query } from '../config/database';

export type EventType =
  | 'login'
  | 'register'
  | 'deploy'
  | 'deploy_failed'
  | 'uninstall'
  | 'stop'
  | 'restart'
  | 'admin_action';

interface LogParams {
  userId?: string | null;
  workspaceId?: string | null;
  eventType: EventType;
  action: string;
  metadata?: Record<string, unknown>;
}

/**
 * Log an activity event. Fire-and-forget — never throws.
 */
export async function logActivity(params: LogParams): Promise<void> {
  try {
    await query(
      `INSERT INTO activity_log (user_id, workspace_id, event_type, action, metadata)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        params.userId || null,
        params.workspaceId || null,
        params.eventType,
        params.action,
        JSON.stringify(params.metadata || {}),
      ],
    );
  } catch (err) {
    // Never let logging break the main flow
    console.error('[ActivityLogger] Failed to log:', err);
  }
}
