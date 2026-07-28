/**
 * Cloudflare DNS Service
 *
 * Creates and deletes DNS A records via the Cloudflare API.
 * Used to automatically point app subdomains to user Hetzner servers.
 *
 * Record format: {app_name}-{workspace_slug}.{domain} → server IPv4
 */

import { env } from '../config/env';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';

interface CloudflareDnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
  ttl: number;
}

interface CloudflareResponse<T> {
  success: boolean;
  errors: { code: number; message: string }[];
  result: T;
}

/**
 * Get the Cloudflare Zone ID for the configured domain.
 * Caches the result in memory.
 */
let cachedZoneId: string | null = null;

async function getZoneId(): Promise<string> {
  if (cachedZoneId) return cachedZoneId;

  const token = env.CF_DNS_API_TOKEN;
  if (!token) {
    throw new Error('CF_DNS_API_TOKEN is not configured');
  }

  const domain = env.DOMAIN;
  if (!domain) {
    throw new Error('DOMAIN is not configured');
  }

  const res = await fetch(`${CF_API_BASE}/zones?name=${domain}`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });

  const data = await res.json() as CloudflareResponse<{ id: string }[]>;

  if (!data.success || data.result.length === 0) {
    throw new Error(`Cloudflare zone not found for domain: ${domain}`);
  }

  cachedZoneId = data.result[0].id;
  return cachedZoneId;
}

/**
 * Create a DNS A record pointing a subdomain to an IP address.
 *
 * @param subdomain - Full subdomain (e.g., "uptime-kuma-my-workspace")
 * @param ipv4 - Target IPv4 address
 * @param proxied - Whether to proxy through Cloudflare (default: false for direct access)
 */
export async function createDnsRecord(
  subdomain: string,
  ipv4: string,
  proxied = false,
): Promise<CloudflareDnsRecord | null> {
  const token = env.CF_DNS_API_TOKEN;
  if (!token || !env.DOMAIN) {
    // DNS not configured, skip silently
    return null;
  }

  try {
    const zoneId = await getZoneId();
    const recordName = `${subdomain}.${env.DOMAIN}`;

    // Check if record already exists
    const existingRes = await fetch(
      `${CF_API_BASE}/zones/${zoneId}/dns_records?type=A&name=${recordName}`,
      { headers: { 'Authorization': `Bearer ${token}` } },
    );
    const existingData = await existingRes.json() as CloudflareResponse<CloudflareDnsRecord[]>;

    if (existingData.success && existingData.result.length > 0) {
      // Update existing record if IP changed
      const existing = existingData.result[0];
      if (existing.content === ipv4) {
        return existing; // Already correct
      }

      // Update the record
      const updateRes = await fetch(
        `${CF_API_BASE}/zones/${zoneId}/dns_records/${existing.id}`,
        {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ content: ipv4, proxied }),
        },
      );
      const updateData = await updateRes.json() as CloudflareResponse<CloudflareDnsRecord>;
      if (updateData.success) {
        console.log(`[Cloudflare] Updated DNS record: ${recordName} → ${ipv4}`);
        return updateData.result;
      }
    }

    // Create new record
    const createRes = await fetch(
      `${CF_API_BASE}/zones/${zoneId}/dns_records`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'A',
          name: recordName,
          content: ipv4,
          ttl: 300, // 5 minutes
          proxied,
        }),
      },
    );

    const createData = await createRes.json() as CloudflareResponse<CloudflareDnsRecord>;

    if (createData.success) {
      console.log(`[Cloudflare] Created DNS record: ${recordName} → ${ipv4}`);
      return createData.result;
    }

    console.error(`[Cloudflare] Failed to create DNS record: ${JSON.stringify(createData.errors)}`);
    return null;
  } catch (error) {
    console.error(`[Cloudflare] DNS error: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

/**
 * Delete a DNS A record for a subdomain.
 */
export async function deleteDnsRecord(subdomain: string): Promise<boolean> {
  const token = env.CF_DNS_API_TOKEN;
  if (!token || !env.DOMAIN) return false;

  try {
    const zoneId = await getZoneId();
    const recordName = `${subdomain}.${env.DOMAIN}`;

    const res = await fetch(
      `${CF_API_BASE}/zones/${zoneId}/dns_records?type=A&name=${recordName}`,
      { headers: { 'Authorization': `Bearer ${token}` } },
    );
    const data = await res.json() as CloudflareResponse<CloudflareDnsRecord[]>;

    if (data.success && data.result.length > 0) {
      for (const record of data.result) {
        await fetch(`${CF_API_BASE}/zones/${zoneId}/dns_records/${record.id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` },
        });
      }
      console.log(`[Cloudflare] Deleted DNS record: ${recordName}`);
      return true;
    }

    return false;
  } catch (error) {
    console.error(`[Cloudflare] DNS delete error: ${error instanceof Error ? error.message : error}`);
    return false;
  }
}
