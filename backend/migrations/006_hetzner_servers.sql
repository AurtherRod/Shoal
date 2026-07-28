-- Migration: 006_hetzner_servers
-- Description: Create hetzner_servers table for tracking provisioned Hetzner Cloud servers
-- Created at: 2025-01-01

-- Create server status enum
CREATE TYPE server_status AS ENUM (
  'provisioning',
  'initializing',
  'running',
  'stopping',
  'off',
  'deleting',
  'error'
);

-- Create hetzner_servers table
CREATE TABLE hetzner_servers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  hetzner_server_id INTEGER UNIQUE,
  server_name VARCHAR(255) NOT NULL,
  ipv4_address VARCHAR(45),
  ipv6_address VARCHAR(45),
  server_type VARCHAR(100) NOT NULL,
  status server_status NOT NULL DEFAULT 'provisioning',
  location VARCHAR(100) NOT NULL,
  error_output TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes for efficient lookups
CREATE INDEX idx_hetzner_servers_workspace_id ON hetzner_servers(workspace_id);
CREATE INDEX idx_hetzner_servers_hetzner_server_id ON hetzner_servers(hetzner_server_id);
CREATE INDEX idx_hetzner_servers_status ON hetzner_servers(status);

-- Add status column to users table for approval workflow
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending_approval';
CREATE INDEX idx_users_status ON users(status);
