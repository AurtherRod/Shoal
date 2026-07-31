-- Add single-container applications compatible with SSH + Docker + Traefik deployment.
INSERT INTO app_catalog (
  app_name, description, memory_mb, docker_image, image_tag, default_env, required_ports
)
VALUES
  (
    'excalidraw',
    'Collaborative whiteboard for diagrams and sketches',
    256,
    'excalidraw/excalidraw',
    'sha-4bfc5bb',
    '{}',
    '{"http": 80}'
  ),
  (
    'stirling-pdf',
    'Self-hosted PDF conversion and editing toolkit',
    768,
    'stirlingtools/stirling-pdf',
    '2.14.2-ultra-lite',
    '{}',
    '{"http": 8080}'
  ),
  (
    'changedetection',
    'Website change detection and notification service',
    512,
    'linuxserver/changedetection.io',
    '0.55.8',
    '{"PUID": "1000", "PGID": "1000", "TZ": "Etc/UTC"}',
    '{"http": 5000}'
  ),
  (
    'pairdrop',
    'Private peer-to-peer file sharing in the browser',
    256,
    'linuxserver/pairdrop',
    '1.11.2',
    '{"PUID": "1000", "PGID": "1000", "TZ": "Etc/UTC"}',
    '{"http": 3000}'
  )
ON CONFLICT (app_name) DO UPDATE SET
  description = EXCLUDED.description,
  memory_mb = EXCLUDED.memory_mb,
  docker_image = EXCLUDED.docker_image,
  image_tag = EXCLUDED.image_tag,
  default_env = EXCLUDED.default_env,
  required_ports = EXCLUDED.required_ports;
