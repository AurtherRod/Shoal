-- Migration: 002_seed_app_catalog
-- Description: Seed app_catalog with Twenty CRM and Chatwoot entries
-- Created at: 2024-01-01

INSERT INTO app_catalog (app_name, description, memory_mb, docker_image, image_tag, default_env, required_ports)
VALUES
  (
    'twenty',
    'Open-source CRM alternative to Salesforce',
    1024,
    'twentycrm/twenty',
    'latest',
    '{"PORT": "3000"}',
    '{"http": 3000}'
  ),
  (
    'chatwoot',
    'Open-source customer engagement platform',
    1536,
    'chatwoot/chatwoot',
    'latest',
    '{"RAILS_ENV": "production", "PORT": "3000"}',
    '{"http": 3000}'
  )
ON CONFLICT (app_name) DO NOTHING;
