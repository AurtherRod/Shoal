# Tech Stack & Constraints

- We are running on a highly constrained 8GB RAM VPS.
- Prioritize memory efficiency in all deployment scripts.
- Never suggest spinning up dedicated databases for individual apps; always use the central multi-tenant PostgreSQL instance.
- Ensure all Traefik configurations automatically use Let's Encrypt for `*.shoalai.cloud`.
