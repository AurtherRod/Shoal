-- Migration: 003_ai_credits_and_audit
-- Description: Create ai_credits table for workspace credit budgets and agent_audit_log for prompt logging
-- Created at: 2024-01-01

-- AI credits table: tracks daily token usage per workspace
CREATE TABLE IF NOT EXISTS ai_credits (
  workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  daily_limit INT NOT NULL DEFAULT 50000,
  used_today INT NOT NULL DEFAULT 0,
  last_reset_date DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Agent audit log: stores prompt/response history for audit
CREATE TABLE IF NOT EXISTS agent_audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL,
  tokens_used INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_agent_audit_log_workspace ON agent_audit_log(workspace_id);
CREATE INDEX idx_agent_audit_log_created_at ON agent_audit_log(created_at);
