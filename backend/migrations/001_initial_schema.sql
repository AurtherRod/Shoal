-- Migration: 001_initial_schema
-- Description: Create platform schema with users, workspaces, app_catalog, app_instances, and app_connectors tables
-- Created at: 2024-01-01

-- Create migrations tracking table
CREATE TABLE IF NOT EXISTS migrations (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  executed_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create custom ENUM types
CREATE TYPE app_instance_status AS ENUM ('deploying', 'running', 'stopped', 'error', 'removal-pending');
CREATE TYPE app_connector_status AS ENUM ('active', 'inactive', 'error');

-- Create extension for UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);

-- Workspaces table
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug VARCHAR(63) UNIQUE NOT NULL,
  db_schema_name VARCHAR(63) UNIQUE NOT NULL,
  db_role_name VARCHAR(63) UNIQUE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workspaces_user_id ON workspaces(user_id);
CREATE INDEX idx_workspaces_slug ON workspaces(slug);

-- App catalog table
CREATE TABLE app_catalog (
  app_name VARCHAR(100) PRIMARY KEY,
  description VARCHAR(200) NOT NULL,
  memory_mb INT NOT NULL CHECK (memory_mb > 0),
  docker_image VARCHAR(255) NOT NULL,
  image_tag VARCHAR(100) NOT NULL DEFAULT 'latest',
  default_env JSONB,
  required_ports JSONB
);

-- App instances table
CREATE TABLE app_instances (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  app_name VARCHAR(100) NOT NULL REFERENCES app_catalog(app_name),
  status app_instance_status NOT NULL DEFAULT 'deploying',
  subdomain_url VARCHAR(255) UNIQUE,
  swarm_service_id VARCHAR(255),
  memory_limit_mb INT NOT NULL,
  volume_path VARCHAR(500) NOT NULL,
  deployed_at TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(workspace_id, app_name)
);

CREATE INDEX idx_app_instances_workspace_id ON app_instances(workspace_id);
CREATE INDEX idx_app_instances_status ON app_instances(status);

-- App connectors table
CREATE TABLE app_connectors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  app_instance_id UUID UNIQUE REFERENCES app_instances(id) ON DELETE SET NULL,
  connector_type VARCHAR(100) NOT NULL,
  credentials JSONB NOT NULL,
  base_url VARCHAR(255) NOT NULL,
  status app_connector_status NOT NULL DEFAULT 'active',
  registered_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_app_connectors_workspace_id ON app_connectors(workspace_id);
CREATE INDEX idx_app_connectors_app_instance_id ON app_connectors(app_instance_id);
