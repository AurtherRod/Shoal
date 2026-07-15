import { query } from '../config/database';
import { ResourceExhaustedError } from '../utils/errors';

const DEFAULT_DAILY_LIMIT = 100000;

export interface BudgetStatus {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
}

/**
 * Ensures an ai_credits row exists for the given workspace.
 * If no row exists, creates one with the default daily limit.
 */
async function ensureCreditRow(workspaceId: string): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  await query(
    `INSERT INTO ai_credits (workspace_id, daily_limit, used_today, last_reset_date)
     VALUES ($1, $2, 0, $3)
     ON CONFLICT (workspace_id) DO NOTHING`,
    [workspaceId, DEFAULT_DAILY_LIMIT, today]
  );
}

/**
 * Resets used_today to 0 for all workspaces where last_reset_date is before today.
 * This ensures credits are refreshed daily.
 */
export async function resetDaily(): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  await query(
    `UPDATE ai_credits
     SET used_today = 0, last_reset_date = $1
     WHERE last_reset_date < $1`,
    [today]
  );
}

/**
 * Checks the AI credit budget for a workspace.
 * Ensures the credit row exists and resets daily if needed.
 * Returns current budget status including whether the workspace is allowed to make AI requests.
 */
export async function checkBudget(workspaceId: string): Promise<BudgetStatus> {
  await ensureCreditRow(workspaceId);
  await resetDaily();

  const result = await query(
    'SELECT daily_limit, used_today FROM ai_credits WHERE workspace_id = $1',
    [workspaceId]
  );

  const row = result.rows[0];
  const used = row.used_today;
  const limit = row.daily_limit;
  const remaining = Math.max(0, limit - used);
  const allowed = used < limit;

  return { allowed, used, limit, remaining };
}

/**
 * Deducts tokens from the workspace's daily AI credit budget.
 * Throws ResourceExhaustedError if the workspace has exceeded its daily limit.
 */
export async function deductCredits(workspaceId: string, tokensUsed: number): Promise<void> {
  const budget = await checkBudget(workspaceId);

  if (!budget.allowed) {
    throw new ResourceExhaustedError('Daily AI credit limit exceeded', {
      used: budget.used,
      limit: budget.limit,
      remaining: 0,
    });
  }

  await query(
    'UPDATE ai_credits SET used_today = used_today + $1 WHERE workspace_id = $2',
    [tokensUsed, workspaceId]
  );
}
