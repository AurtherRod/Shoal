-- Migration: 005_app_metrics
-- Description: Store periodic CPU, memory, network snapshots per app instance

CREATE TABLE IF NOT EXISTS app_metrics (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  app_instance_id UUID NOT NULL REFERENCES app_instances(id) ON DELETE CASCADE,
  cpu_percent REAL NOT NULL DEFAULT 0,
  memory_usage_mb REAL NOT NULL DEFAULT 0,
  memory_limit_mb REAL NOT NULL DEFAULT 0,
  network_rx_bytes BIGINT NOT NULL DEFAULT 0,
  network_tx_bytes BIGINT NOT NULL DEFAULT 0,
  recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_app_metrics_instance_time ON app_metrics(app_instance_id, recorded_at DESC);

-- Auto-cleanup: keep only 7 days of metrics
CREATE OR REPLACE FUNCTION cleanup_old_metrics() RETURNS trigger AS $$
BEGIN
  DELETE FROM app_metrics WHERE recorded_at < NOW() - INTERVAL '7 days';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Run cleanup every 100 inserts (approximate)
CREATE OR REPLACE TRIGGER trg_cleanup_metrics
  AFTER INSERT ON app_metrics
  FOR EACH STATEMENT
  EXECUTE FUNCTION cleanup_old_metrics();
