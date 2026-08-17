-- Add explicit tier column to app_catalog
-- Values: 'lite', 'medium', 'ai-studio'
ALTER TABLE app_catalog ADD COLUMN IF NOT EXISTS tier VARCHAR(20) DEFAULT 'lite';
UPDATE app_catalog SET tier = 'lite' WHERE memory_mb <= 512 AND tier = 'lite';
UPDATE app_catalog SET tier = 'medium' WHERE memory_mb > 512 AND memory_mb <= 2048 AND tier = 'lite';
UPDATE app_catalog SET tier = 'ai-studio' WHERE memory_mb > 2048 AND tier = 'lite';
