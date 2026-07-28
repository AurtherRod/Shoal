/**
 * Generates an access link for a deployed application.
 *
 * @param appName - Name of the application
 * @param workspaceSlug - Slug of the user's workspace
 * @param domain - Platform domain (from DOMAIN env var), undefined if not configured
 * @param serverIpv4 - Server's IPv4 address
 * @param applicationPort - Port exposed by the application container (1024-65535)
 * @returns The generated access link URL
 */
export function generateAccessLink(
  appName: string,
  workspaceSlug: string,
  domain: string | undefined,
  serverIpv4: string,
  applicationPort: number,
): string {
  if (domain) {
    // Format: https://{app}.{workspace}.{domain}
    // Wildcard DNS *.{workspace}.{domain} points to user's server
    return `https://${appName}.${workspaceSlug}.${domain}`;
  }
  return `http://${serverIpv4}:${applicationPort}`;
}
