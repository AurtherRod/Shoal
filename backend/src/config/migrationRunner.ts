import fs from 'fs';
import path from 'path';
import { Pool, PoolClient } from 'pg';
import { pool } from './database';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

interface Migration {
  name: string;
  sql: string;
}

async function ensureMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      executed_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
}

async function getExecutedMigrations(client: PoolClient): Promise<string[]> {
  const result = await client.query('SELECT name FROM migrations ORDER BY id ASC');
  return result.rows.map((row: { name: string }) => row.name);
}

function loadMigrationFiles(): Migration[] {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.log('No migrations directory found. Skipping migrations.');
    return [];
  }

  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  return files.map((file) => ({
    name: file,
    sql: fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8'),
  }));
}

export async function runMigrations(connectionPool?: Pool): Promise<void> {
  const dbPool = connectionPool || pool;
  const client = await dbPool.connect();

  try {
    await ensureMigrationsTable(client);
    const executed = await getExecutedMigrations(client);
    const migrations = loadMigrationFiles();

    const pending = migrations.filter((m) => !executed.includes(m.name));

    if (pending.length === 0) {
      console.log('No pending migrations.');
      return;
    }

    console.log(`Running ${pending.length} pending migration(s)...`);

    for (const migration of pending) {
      console.log(`  Running: ${migration.name}`);
      await client.query('BEGIN');

      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO migrations (name) VALUES ($1)',
          [migration.name]
        );
        await client.query('COMMIT');
        console.log(`  Completed: ${migration.name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        console.error(`  Failed: ${migration.name}`, error);
        throw error;
      }
    }

    console.log('All migrations completed successfully.');
  } finally {
    client.release();
  }
}

export async function rollbackLastMigration(connectionPool?: Pool): Promise<void> {
  const dbPool = connectionPool || pool;
  const client = await dbPool.connect();

  try {
    await ensureMigrationsTable(client);
    const result = await client.query(
      'SELECT name FROM migrations ORDER BY id DESC LIMIT 1'
    );

    if (result.rows.length === 0) {
      console.log('No migrations to roll back.');
      return;
    }

    const lastMigration = result.rows[0].name as string;
    console.log(`Rolling back: ${lastMigration}`);

    await client.query('BEGIN');
    try {
      await client.query(
        'DELETE FROM migrations WHERE name = $1',
        [lastMigration]
      );
      await client.query('COMMIT');
      console.log(`Rolled back tracking for: ${lastMigration}`);
      console.log('Note: SQL changes are not automatically reversed. Manual cleanup may be needed.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    client.release();
  }
}

// CLI entry point for running migrations directly
if (require.main === module) {
  const command = process.argv[2] || 'up';

  (async () => {
    try {
      if (command === 'up') {
        await runMigrations();
      } else if (command === 'rollback') {
        await rollbackLastMigration();
      } else {
        console.error(`Unknown command: ${command}. Use 'up' or 'rollback'.`);
        process.exit(1);
      }
    } catch (error) {
      console.error('Migration failed:', error);
      process.exit(1);
    } finally {
      await pool.end();
    }
  })();
}
