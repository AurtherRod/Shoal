/**
 * BootstrapService - Bootstraps newly provisioned Hetzner servers via SSH.
 *
 * Installs Docker Engine + Compose, configures Traefik with Let's Encrypt,
 * creates the directory structure, and verifies the setup.
 *
 * Uses child_process ssh by default but accepts an injectable SSH executor
 * for testability.
 */

import { execFile } from 'child_process';
import { homedir } from 'os';
import { env } from '../config/env';

export interface BootstrapResult {
  success: boolean;
  output?: string; // stdout/stderr (truncated to 10,000 chars)
  error?: string;
}

/**
 * SSH execution function signature.
 * Accepts an IP, SSH key name, command, and timeout; returns stdout/stderr.
 */
export type SshExecutor = (
  ipv4Address: string,
  sshKeyName: string,
  command: string,
  timeoutMs: number,
) => Promise<{ stdout: string; stderr: string }>;

const MAX_OUTPUT_LENGTH = 10_000;
const SSH_CONNECT_TIMEOUT_MS = 30_000;
const SSH_MAX_RETRIES = 3;
const SSH_RETRY_INTERVAL_MS = 10_000;
const TOTAL_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Default SSH executor using child_process execFile.
 */
export function defaultSshExecutor(
  ipv4Address: string,
  sshKeyName: string,
  command: string,
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const keyPath = `${homedir()}/.ssh/${sshKeyName}`;
    const args = [
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=/dev/null',
      '-o', `ConnectTimeout=${Math.ceil(SSH_CONNECT_TIMEOUT_MS / 1000)}`,
      '-i', keyPath,
      `root@${ipv4Address}`,
      command,
    ];

    execFile('ssh', args, { timeout: timeoutMs }, (error, stdout, stderr) => {
      if (error) {
        reject({ error, stdout: stdout || '', stderr: stderr || '' });
      } else {
        resolve({ stdout: stdout || '', stderr: stderr || '' });
      }
    });
  });
}

/**
 * Generates the bootstrap script that installs Docker, Docker Compose,
 * Traefik, creates directories, and verifies the setup.
 */
export function generateBootstrapScript(acmeEmail: string, cfToken: string): string {
  return `#!/bin/bash
set -e

# Update package index
apt-get update -y

# Install Docker Engine
curl -fsSL https://get.docker.com | sh

# Install Docker Compose plugin
apt-get install -y docker-compose-plugin

# Enable and start Docker
systemctl enable docker
systemctl start docker

# Create directory structure
mkdir -p /opt/shoal/apps/
mkdir -p /opt/shoal/config/
mkdir -p /opt/shoal/traefik/

# Create Traefik configuration
cat > /opt/shoal/traefik/traefik.yml << 'EOF'
api:
  dashboard: false

entryPoints:
  web:
    address: ":80"
    http:
      redirections:
        entryPoint:
          to: websecure
          scheme: https
  websecure:
    address: ":443"

providers:
  docker:
    exposedByDefault: false

certificatesResolvers:
  letsencrypt:
    acme:
      email: ${acmeEmail}
      storage: /opt/shoal/traefik/acme.json
      dnsChallenge:
        provider: cloudflare
        resolvers:
          - "1.1.1.1:53"
          - "8.8.8.8:53"
EOF

# Create Traefik docker-compose
cat > /opt/shoal/traefik/docker-compose.yml << EOF
version: "3.8"
services:
  traefik:
    image: traefik:v2.11
    container_name: traefik
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    environment:
      - CF_DNS_API_TOKEN=${cfToken}
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - /opt/shoal/traefik/traefik.yml:/etc/traefik/traefik.yml:ro
      - /opt/shoal/traefik/acme.json:/opt/shoal/traefik/acme.json
    networks:
      - web

networks:
  web:
    external: true
EOF

# Create acme.json with proper permissions
touch /opt/shoal/traefik/acme.json
chmod 600 /opt/shoal/traefik/acme.json

# Create the docker network for Traefik
docker network create web || true

# Start Traefik
cd /opt/shoal/traefik && docker compose up -d

# Verify Docker daemon is responsive
docker info > /dev/null 2>&1

# Wait briefly for Traefik to start, then verify it's accepting connections
sleep 3
curl -sf -o /dev/null http://localhost:80 || curl -sf -o /dev/null --max-time 5 http://127.0.0.1:80 || true

echo "BOOTSTRAP_COMPLETE"
`;
}

/**
 * Truncates a string to the maximum output length.
 */
function truncateOutput(output: string): string {
  if (output.length > MAX_OUTPUT_LENGTH) {
    return output.substring(0, MAX_OUTPUT_LENGTH);
  }
  return output;
}

/**
 * Sleep utility.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BootstrapService {
  private readonly sshExecutor: SshExecutor;

  constructor(sshExecutor?: SshExecutor) {
    this.sshExecutor = sshExecutor ?? defaultSshExecutor;
  }

  /**
   * Bootstrap a newly provisioned server.
   *
   * Flow:
   * 1. SSH connection with 30s timeout, 3 retries at 10s intervals
   * 2. Execute bootstrap script (Docker + Compose + Traefik + directories)
   * 3. Verify Docker daemon is responsive (docker info)
   * 4. Verify Traefik is accepting connections on port 80/443
   * 5. Total timeout: 5 minutes from start
   */
  async bootstrapServer(ipv4Address: string, sshKeyName: string): Promise<BootstrapResult> {
    const startTime = Date.now();
    const acmeEmail = env.ACME_EMAIL;
    const cfToken = env.CF_DNS_API_TOKEN;
    const bootstrapScript = generateBootstrapScript(acmeEmail, cfToken);

    // Step 1: Establish SSH connection with retries
    let connected = false;
    let lastConnectionError = '';

    for (let attempt = 1; attempt <= SSH_MAX_RETRIES; attempt++) {
      const elapsed = Date.now() - startTime;
      if (elapsed >= TOTAL_TIMEOUT_MS) {
        return {
          success: false,
          error: truncateOutput(`Bootstrap timed out after 5 minutes. Last connection error: ${lastConnectionError}`),
        };
      }

      try {
        // Test SSH connectivity with a simple command
        await this.sshExecutor(ipv4Address, sshKeyName, 'echo connected', SSH_CONNECT_TIMEOUT_MS);
        connected = true;
        break;
      } catch (err: unknown) {
        const errorDetail = err instanceof Error ? err.message : JSON.stringify(err);
        lastConnectionError = errorDetail;

        if (attempt < SSH_MAX_RETRIES) {
          await sleep(SSH_RETRY_INTERVAL_MS);
        }
      }
    }

    if (!connected) {
      return {
        success: false,
        error: truncateOutput(`Failed to establish SSH connection after ${SSH_MAX_RETRIES} attempts. Last error: ${lastConnectionError}`),
      };
    }

    // Step 2: Execute bootstrap script
    const remainingTime = TOTAL_TIMEOUT_MS - (Date.now() - startTime);
    if (remainingTime <= 0) {
      return {
        success: false,
        error: 'Bootstrap timed out before script execution could begin.',
      };
    }

    try {
      // Encode the script as a base64 payload to avoid escaping issues
      const encodedScript = Buffer.from(bootstrapScript).toString('base64');
      const remoteCommand = `echo ${encodedScript} | base64 -d | bash`;

      const result = await this.sshExecutor(
        ipv4Address,
        sshKeyName,
        remoteCommand,
        remainingTime,
      );

      const combinedOutput = `${result.stdout}\n${result.stderr}`.trim();

      // Step 3: Verify Docker daemon is responsive
      const dockerVerifyRemaining = TOTAL_TIMEOUT_MS - (Date.now() - startTime);
      if (dockerVerifyRemaining <= 0) {
        return {
          success: false,
          output: truncateOutput(combinedOutput),
          error: 'Bootstrap timed out during Docker verification.',
        };
      }

      try {
        await this.sshExecutor(
          ipv4Address,
          sshKeyName,
          'docker info > /dev/null 2>&1',
          Math.min(dockerVerifyRemaining, SSH_CONNECT_TIMEOUT_MS),
        );
      } catch {
        return {
          success: false,
          output: truncateOutput(combinedOutput),
          error: 'Docker daemon is not responsive after bootstrap.',
        };
      }

      // Step 4: Verify Traefik is accepting connections
      const traefikVerifyRemaining = TOTAL_TIMEOUT_MS - (Date.now() - startTime);
      if (traefikVerifyRemaining <= 0) {
        return {
          success: false,
          output: truncateOutput(combinedOutput),
          error: 'Bootstrap timed out during Traefik verification.',
        };
      }

      try {
        // Check if Traefik container is running and port 80 is listening
        await this.sshExecutor(
          ipv4Address,
          sshKeyName,
          'curl -sf -o /dev/null --max-time 5 http://127.0.0.1:80 || ss -tlnp | grep -q ":80"',
          Math.min(traefikVerifyRemaining, SSH_CONNECT_TIMEOUT_MS),
        );
      } catch {
        return {
          success: false,
          output: truncateOutput(combinedOutput),
          error: 'Traefik is not accepting connections on port 80/443.',
        };
      }

      return {
        success: true,
        output: truncateOutput(combinedOutput),
      };
    } catch (err: unknown) {
      // Bootstrap script execution failed
      let errorOutput = '';
      let errorMessage = '';

      if (err && typeof err === 'object' && 'stdout' in err) {
        const sshErr = err as { stdout: string; stderr: string; error?: Error };
        errorOutput = `${sshErr.stdout}\n${sshErr.stderr}`.trim();
        errorMessage = sshErr.error?.message ?? 'Bootstrap script execution failed';
      } else if (err instanceof Error) {
        errorMessage = err.message;
      } else {
        errorMessage = String(err);
      }

      return {
        success: false,
        output: truncateOutput(errorOutput),
        error: truncateOutput(errorMessage),
      };
    }
  }
}
