-- Use Stirling PDF's lower-footprint image for small Hetzner workspace servers.
UPDATE app_catalog
SET memory_mb = 768,
    image_tag = '2.14.2-ultra-lite'
WHERE app_name = 'stirling-pdf';
