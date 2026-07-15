// Set required environment variables for tests before any module imports
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://localhost:5432/shoalai_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing';
process.env.NODE_ENV = 'test';
