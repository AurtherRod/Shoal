/**
 * Unit tests for the Agent route
 *
 * Tests the POST /api/workspaces/:wsId/agent/prompt endpoint.
 */

import request from 'supertest';
import express from 'express';
import agentRoutes from '../../../src/routes/agent';
import { errorHandler } from '../../../src/middleware/errorHandler';
import * as agentService from '../../../src/services/agentService';
import * as workspaceService from '../../../src/services/workspaceService';

// Mock dependencies
jest.mock('../../../src/services/agentService', () => {
  const actual = jest.requireActual('../../../src/services/agentService');
  return {
    ...actual,
    executePrompt: jest.fn(),
  };
});
jest.mock('../../../src/services/workspaceService');
// Since agent routes no longer import authenticate directly (it's applied globally in app.ts),
// we add a middleware that simulates what authenticate does for these isolated route tests.
jest.mock('../../../src/middleware/authenticate', () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = 'test-user-id';
    next();
  },
}));
jest.mock('../../../src/config/env', () => ({
  env: {
    JWT_SECRET: 'test-secret',
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://localhost/test',
    PORT: 3000,
    DOCKER_SOCKET_PATH: '/var/run/docker.sock',
    DOMAIN: 'shoalai.cloud',
    ACME_EMAIL: 'admin@shoalai.cloud',
    BACKUP_ENCRYPTION_KEY: '',
    LLM_API_KEY: '',
    LLM_API_URL: 'https://api.openai.com/v1',
  },
}));

const mockExecutePrompt = agentService.executePrompt as jest.MockedFunction<typeof agentService.executePrompt>;
const mockGetWorkspaceById = workspaceService.getWorkspaceById as jest.MockedFunction<typeof workspaceService.getWorkspaceById>;

describe('Agent Routes', () => {
  let app: express.Application;
  const wsId = '550e8400-e29b-41d4-a716-446655440000';

  beforeAll(() => {
    app = express();
    app.use(express.json());
    // Simulate global auth middleware setting req.userId
    app.use((req: any, _res: any, next: any) => {
      req.userId = 'test-user-id';
      next();
    });
    app.use('/api/workspaces/:wsId/agent', agentRoutes);
    app.use(errorHandler);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWorkspaceById.mockResolvedValue({
      id: wsId,
      user_id: 'test-user-id',
      slug: 'test-workspace',
      db_schema_name: 'ws_test_workspace',
      db_role_name: 'role_test_workspace',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as any);
  });

  describe('POST /api/workspaces/:wsId/agent/prompt', () => {
    it('should return 200 with agent response on success', async () => {
      mockExecutePrompt.mockResolvedValue({
        response: 'Here are your recent deals...',
        sources: ['twenty'],
        tokens_used: 1250,
      });

      const res = await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: 'Show my recent deals' });

      expect(res.status).toBe(200);
      expect(res.body.response).toBe('Here are your recent deals...');
      expect(res.body.sources).toEqual(['twenty']);
      expect(res.body.tokens_used).toBe(1250);
    });

    it('should return 400 when message is missing', async () => {
      const res = await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when message is empty string', async () => {
      const res = await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when message is not a string', async () => {
      const res = await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: 123 });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 429 when credit budget is exceeded', async () => {
      mockExecutePrompt.mockRejectedValue(
        new agentService.CreditExceededError('Daily AI credit limit exceeded', {
          dailyLimit: 50000,
          usedToday: 50000,
          remaining: 0,
        })
      );

      const res = await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: 'Show my deals' });

      expect(res.status).toBe(429);
    });

    it('should pass workspaceId and userId to executePrompt', async () => {
      mockExecutePrompt.mockResolvedValue({
        response: 'Response',
        sources: [],
        tokens_used: 100,
      });

      await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: 'Test message' });

      expect(mockExecutePrompt).toHaveBeenCalledWith(wsId, 'test-user-id', 'Test message');
    });

    it('should trim the message before passing to agent service', async () => {
      mockExecutePrompt.mockResolvedValue({
        response: 'Response',
        sources: [],
        tokens_used: 100,
      });

      await request(app)
        .post(`/api/workspaces/${wsId}/agent/prompt`)
        .send({ message: '  Show my deals  ' });

      expect(mockExecutePrompt).toHaveBeenCalledWith(wsId, 'test-user-id', 'Show my deals');
    });
  });
});
