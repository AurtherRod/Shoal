import fs from 'fs';
import path from 'path';

jest.mock('@/config/env', () => ({
  env: {
    DATABASE_URL: 'postgresql://test:test@localhost:5432/testdb',
    NODE_ENV: 'test',
  },
}));

// Mock pg Pool
const mockQuery = jest.fn();
const mockRelease = jest.fn();
const mockConnect = jest.fn().mockResolvedValue({
  query: mockQuery,
  release: mockRelease,
});
const mockEnd = jest.fn();

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => ({
    connect: mockConnect,
    query: mockQuery,
    end: mockEnd,
    on: jest.fn(),
  })),
}));

describe('Migration Runner', () => {
  const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery.mockReset();
    jest.resetModules();
  });

  it('migration files should exist in the migrations directory', () => {
    expect(fs.existsSync(MIGRATIONS_DIR)).toBe(true);

    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThanOrEqual(2);
    expect(files).toContain('001_initial_schema.sql');
    expect(files).toContain('002_seed_app_catalog.sql');
  });

  it('migration files should be ordered by filename prefix', () => {
    const files = fs.readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (let i = 0; i < files.length - 1; i++) {
      expect(files[i] < files[i + 1]).toBe(true);
    }
  });

  it('initial migration should create all required tables', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '001_initial_schema.sql'),
      'utf-8'
    );

    expect(sql).toContain('CREATE TABLE users');
    expect(sql).toContain('CREATE TABLE workspaces');
    expect(sql).toContain('CREATE TABLE app_catalog');
    expect(sql).toContain('CREATE TABLE app_instances');
    expect(sql).toContain('CREATE TABLE app_connectors');
  });

  it('initial migration should create required ENUM types', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '001_initial_schema.sql'),
      'utf-8'
    );

    expect(sql).toContain('CREATE TYPE app_instance_status AS ENUM');
    expect(sql).toContain('CREATE TYPE app_connector_status AS ENUM');
    expect(sql).toContain("'deploying'");
    expect(sql).toContain("'running'");
    expect(sql).toContain("'stopped'");
    expect(sql).toContain("'error'");
    expect(sql).toContain("'removal-pending'");
    expect(sql).toContain("'active'");
    expect(sql).toContain("'inactive'");
  });

  it('initial migration should enforce proper constraints', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '001_initial_schema.sql'),
      'utf-8'
    );

    // Users
    expect(sql).toContain('email VARCHAR(255) UNIQUE NOT NULL');
    expect(sql).toContain('password_hash VARCHAR(255) NOT NULL');

    // Workspaces - user_id UNIQUE ensures one workspace per user
    expect(sql).toContain('user_id UUID UNIQUE NOT NULL REFERENCES users(id)');
    expect(sql).toContain('slug VARCHAR(63) UNIQUE NOT NULL');
    expect(sql).toContain('db_schema_name VARCHAR(63) UNIQUE NOT NULL');
    expect(sql).toContain('db_role_name VARCHAR(63) UNIQUE NOT NULL');

    // App catalog
    expect(sql).toContain('memory_mb INT NOT NULL CHECK (memory_mb > 0)');

    // App instances - unique constraint on (workspace_id, app_name)
    expect(sql).toContain('UNIQUE(workspace_id, app_name)');

    // App connectors - unique on app_instance_id
    expect(sql).toContain('app_instance_id UUID UNIQUE REFERENCES app_instances(id)');
  });

  it('seed migration should insert Twenty CRM and Chatwoot', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '002_seed_app_catalog.sql'),
      'utf-8'
    );

    expect(sql).toContain("'twenty'");
    expect(sql).toContain("'Open-source CRM alternative to Salesforce'");
    expect(sql).toContain('1024');
    expect(sql).toContain("'twentycrm/twenty'");

    expect(sql).toContain("'chatwoot'");
    expect(sql).toContain("'Open-source customer engagement platform'");
    expect(sql).toContain('1536');
    expect(sql).toContain("'chatwoot/chatwoot'");
  });

  it('seed migration should use ON CONFLICT DO NOTHING for idempotency', () => {
    const sql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '002_seed_app_catalog.sql'),
      'utf-8'
    );

    expect(sql).toContain('ON CONFLICT (app_name) DO NOTHING');
  });

  it('runMigrations should execute pending migrations', async () => {
    // Setup mock responses
    mockQuery
      // ensureMigrationsTable
      .mockResolvedValueOnce({ rows: [] })
      // getExecutedMigrations
      .mockResolvedValueOnce({ rows: [] })
      // BEGIN for first migration
      .mockResolvedValueOnce({ rows: [] })
      // Execute first migration SQL
      .mockResolvedValueOnce({ rows: [] })
      // INSERT migration record
      .mockResolvedValueOnce({ rows: [] })
      // COMMIT
      .mockResolvedValueOnce({ rows: [] })
      // BEGIN for second migration
      .mockResolvedValueOnce({ rows: [] })
      // Execute second migration SQL
      .mockResolvedValueOnce({ rows: [] })
      // INSERT migration record
      .mockResolvedValueOnce({ rows: [] })
      // COMMIT
      .mockResolvedValueOnce({ rows: [] });

    const { runMigrations } = await import('@/config/migrationRunner');
    const { Pool } = require('pg');
    const mockPool = new Pool();

    await runMigrations(mockPool);

    // Should have called BEGIN and COMMIT for each migration
    expect(mockQuery).toHaveBeenCalledWith('BEGIN');
    expect(mockQuery).toHaveBeenCalledWith('COMMIT');
  });

  it('runMigrations should skip already executed migrations', async () => {
    mockQuery
      // ensureMigrationsTable
      .mockResolvedValueOnce({ rows: [] })
      // getExecutedMigrations - returns all migrations as already run
      .mockResolvedValueOnce({
        rows: [
          { name: '001_initial_schema.sql' },
          { name: '002_seed_app_catalog.sql' },
          { name: '003_ai_credits.sql' },
          { name: '003_ai_credits_and_audit.sql' },
        ],
      });

    const { runMigrations } = await import('@/config/migrationRunner');
    const { Pool } = require('pg');
    const mockPool = new Pool();

    await runMigrations(mockPool);

    // Should only have been called twice: ensureMigrationsTable + getExecutedMigrations
    // No BEGIN/COMMIT calls because there are no pending migrations
    const beginCalls = mockQuery.mock.calls.filter((c: any[]) => c[0] === 'BEGIN');
    expect(beginCalls).toHaveLength(0);
  });

  it('runMigrations should rollback on failure', async () => {
    mockQuery
      // ensureMigrationsTable
      .mockResolvedValueOnce({ rows: [] })
      // getExecutedMigrations
      .mockResolvedValueOnce({ rows: [] })
      // BEGIN
      .mockResolvedValueOnce({ rows: [] })
      // Execute migration SQL - fails
      .mockRejectedValueOnce(new Error('SQL syntax error'))
      // ROLLBACK
      .mockResolvedValueOnce({ rows: [] });

    const { runMigrations } = await import('@/config/migrationRunner');
    const { Pool } = require('pg');
    const mockPool = new Pool();

    await expect(runMigrations(mockPool)).rejects.toThrow('SQL syntax error');
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});
