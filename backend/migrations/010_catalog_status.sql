-- Add status column to app_catalog for managing app lifecycle
-- Values: 'production' (deployable), 'coming-soon' (visible but not deployable), 'disabled' (hidden)
ALTER TABLE app_catalog ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'production';
