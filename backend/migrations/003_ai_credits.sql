-- Migration: 003_ai_credits
-- Description: Create ai_credits table for tracking AI token budget per workspace
-- Created at: 2024-01-01

CREATE TABLE ai_credits (
  workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  daily_limit INT NOT NULL DEFAULT 100000,
  used_today INT NOT NULL DEFAULT 0,
  last_reset_date DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX idx_ai_credits_workspace_id ON ai_credits(workspace_id);
