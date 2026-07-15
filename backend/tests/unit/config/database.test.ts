jest.mock('@/config/env', () => ({
  env: {
    DATABASE_URL: 'postgresql://test:test@localhost:5432/testdb',
    NODE_ENV: 'test',
  },
}));

import { pool, query, closePool } from '@/config/database';

describe('Database Configuration', () => {
  afterAll(async () => {
    await closePool();
  });

  it('should export a pool instance', () => {
    expect(pool).toBeDefined();
    expect(pool).toHaveProperty('connect');
    expect(pool).toHaveProperty('query');
    expect(pool).toHaveProperty('end');
  });

  it('should export a query function', () => {
    expect(query).toBeDefined();
    expect(typeof query).toBe('function');
  });

  it('should export a closePool function', () => {
    expect(closePool).toBeDefined();
    expect(typeof closePool).toBe('function');
  });

  it('pool should have correct configuration', () => {
    // Pool configuration is set via options
    expect(pool.options.connectionString).toBe('postgresql://test:test@localhost:5432/testdb');
    expect(pool.options.max).toBe(20);
    expect(pool.options.idleTimeoutMillis).toBe(30000);
    expect(pool.options.connectionTimeoutMillis).toBe(5000);
  });
});
