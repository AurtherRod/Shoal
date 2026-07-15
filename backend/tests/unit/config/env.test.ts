describe('Environment Configuration', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/testdb';
    process.env.JWT_SECRET = 'test-secret';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should load valid environment configuration', async () => {
    process.env.NODE_ENV = 'development';
    const { env } = await import('@/config/env');

    expect(env.DATABASE_URL).toBe('postgresql://test:test@localhost:5432/testdb');
    expect(env.JWT_SECRET).toBe('test-secret');
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.DOCKER_SOCKET_PATH).toBe('/var/run/docker.sock');
    expect(env.DOMAIN).toBe('shoalai.cloud');
  });

  it('should use custom PORT when provided', async () => {
    process.env.PORT = '4000';
    const { env } = await import('@/config/env');

    expect(env.PORT).toBe(4000);
  });

  it('should throw error when DATABASE_URL is missing', async () => {
    delete process.env.DATABASE_URL;

    await expect(async () => {
      await import('@/config/env');
    }).rejects.toThrow('Missing required environment variable: DATABASE_URL');
  });

  it('should throw error when JWT_SECRET is missing', async () => {
    delete process.env.JWT_SECRET;

    await expect(async () => {
      await import('@/config/env');
    }).rejects.toThrow('Missing required environment variable: JWT_SECRET');
  });

  it('should throw error for invalid NODE_ENV', async () => {
    process.env.NODE_ENV = 'invalid';

    await expect(async () => {
      await import('@/config/env');
    }).rejects.toThrow('Invalid NODE_ENV: invalid');
  });

  it('should throw error for invalid PORT', async () => {
    process.env.PORT = 'abc';

    await expect(async () => {
      await import('@/config/env');
    }).rejects.toThrow('Invalid PORT: must be a number between 1 and 65535');
  });

  it('should throw error for PORT out of range', async () => {
    process.env.PORT = '99999';

    await expect(async () => {
      await import('@/config/env');
    }).rejects.toThrow('Invalid PORT: must be a number between 1 and 65535');
  });

  it('should default optional values when not provided', async () => {
    const { env } = await import('@/config/env');

    expect(env.BACKUP_ENCRYPTION_KEY).toBe('');
    expect(env.LLM_API_KEY).toBe('');
    expect(env.LLM_API_URL).toBe('https://api.openai.com/v1');
  });
});
