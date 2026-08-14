-- Migration: 009_configure_n8n
-- Description: Ensure the n8n catalog entry exposes its real container port (5678)
--              and carries the base env needed for reverse-proxy hosting.
--              Public URL env vars (WEBHOOK_URL, N8N_HOST, N8N_EDITOR_BASE_URL) are
--              injected per workspace at deploy time by SSHDeployService, since they
--              depend on the workspace slug and domain.

INSERT INTO app_catalog (app_name, description, memory_mb, docker_image, image_tag, default_env, required_ports)
VALUES (
  'n8n',
  'Workflow automation platform with 400+ integrations',
  1024,
  'n8nio/n8n',
  '2.33.0',
  '{"N8N_RUNNERS_ENABLED": "true", "N8N_DIAGNOSTICS_ENABLED": "false", "N8N_HIRING_BANNER_ENABLED": "false", "GENERIC_TIMEZONE": "UTC"}',
  '{"http": 5678}'
)
ON CONFLICT (app_name) DO UPDATE SET
  -- Correct the routed port without overwriting an operator-chosen image or tag.
  required_ports = EXCLUDED.required_ports,
  default_env = COALESCE(app_catalog.default_env, '{}'::jsonb) || EXCLUDED.default_env;
