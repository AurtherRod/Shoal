/**
 * TypeScript types for Hetzner server provisioning.
 * Covers server status, database records, and Hetzner API interfaces.
 */

export type ServerStatus =
  | 'provisioning'
  | 'initializing'
  | 'running'
  | 'stopping'
  | 'off'
  | 'deleting'
  | 'error';

export interface ServerRecord {
  id: string;
  workspace_id: string;
  hetzner_server_id: number | null;
  server_name: string;
  ipv4_address: string | null;
  ipv6_address: string | null;
  server_type: string;
  status: ServerStatus;
  location: string;
  error_output: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

export interface HetznerServerCreateParams {
  name: string;
  server_type: string;
  image: string;
  location: string;
  ssh_keys: string[];
}

export interface HetznerServerResponse {
  id: number;
  name: string;
  status: string;
  public_net: {
    ipv4: { ip: string };
    ipv6: { ip: string };
  };
  server_type: { name: string };
}

export interface HetznerActionResponse {
  action: {
    id: number;
    status: string;
    progress: number;
  };
}

export interface HetznerConnectorConfig {
  apiToken: string;
  baseUrl?: string; // defaults to https://api.hetzner.cloud/v1
  timeoutMs?: number; // defaults to 30000
}
