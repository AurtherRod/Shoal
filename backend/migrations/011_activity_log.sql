-- Activity log for tracking all user actions across the platform
-- Used by the admin Logs & Audit page to show a unified activity feed.
CREATE TABLE IF NOT EXISTS activity_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
  event_type VARCHAR(50) NOT NULL,   -- login, register, deploy, uninstall, stop, restart, deploy_failed
  action VARCHAR(255) NOT NULL,       -- human-readable description
  metadata JSONB DEFAULT '{}',        -- extra context (app_name, ip, error, etc.)
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_log_created_at ON activity_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_user ON activity_log (user_id);
CREATE INDEX IF NOT EXISTS idx_activity_log_event_type ON activity_log (event_type);
