import dotenv from 'dotenv';
import path from 'path';

// Try loading .env from current directory first, then parent (monorepo root)
const envResult = dotenv.config({ path: path.resolve(process.cwd(), '.env') });
if (envResult.error) {
  dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
}

interface EnvConfig {
  DATABASE_URL: string;
  JWT_SECRET: string;
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  DOCKER_SOCKET_PATH: string;
  DOMAIN: string;
  ACME_EMAIL: string;
  BACKUP_ENCRYPTION_KEY: string;
  LLM_API_KEY: string;
  LLM_API_URL: string;
  HETZNER_API_TOKEN: string;
  HETZNER_DEFAULT_SERVER_TYPE: string;
  HETZNER_DEFAULT_LOCATION: string;
  HETZNER_DEFAULT_IMAGE: string;
  HETZNER_SSH_KEY_NAME: string;
  CF_DNS_API_TOKEN: string;
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

function loadEnvConfig(): EnvConfig {
  const nodeEnv = optionalEnv('NODE_ENV', 'development');
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error(`Invalid NODE_ENV: ${nodeEnv}. Must be development, production, or test`);
  }

  const port = parseInt(optionalEnv('PORT', '3000'), 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: must be a number between 1 and 65535`);
  }

  return {
    DATABASE_URL: requireEnv('DATABASE_URL'),
    JWT_SECRET: requireEnv('JWT_SECRET'),
    PORT: port,
    NODE_ENV: nodeEnv as EnvConfig['NODE_ENV'],
    DOCKER_SOCKET_PATH: optionalEnv('DOCKER_SOCKET_PATH', '/var/run/docker.sock'),
    DOMAIN: optionalEnv('DOMAIN', 'shoalai.cloud'),
    ACME_EMAIL: optionalEnv('ACME_EMAIL', 'admin@shoalai.cloud'),
    BACKUP_ENCRYPTION_KEY: optionalEnv('BACKUP_ENCRYPTION_KEY', ''),
    LLM_API_KEY: optionalEnv('LLM_API_KEY', ''),
    LLM_API_URL: optionalEnv('LLM_API_URL', 'https://api.openai.com/v1'),
    HETZNER_API_TOKEN: optionalEnv('HETZNER_API_TOKEN', ''),
    HETZNER_DEFAULT_SERVER_TYPE: optionalEnv('HETZNER_DEFAULT_SERVER_TYPE', '') || 'cx22',
    HETZNER_DEFAULT_LOCATION: optionalEnv('HETZNER_DEFAULT_LOCATION', '') || 'nbg1',
    HETZNER_DEFAULT_IMAGE: optionalEnv('HETZNER_DEFAULT_IMAGE', '') || 'ubuntu-22.04',
    HETZNER_SSH_KEY_NAME: optionalEnv('HETZNER_SSH_KEY_NAME', '') || 'default',
    CF_DNS_API_TOKEN: optionalEnv('CF_DNS_API_TOKEN', ''),
  };
}

export const env = loadEnvConfig();
