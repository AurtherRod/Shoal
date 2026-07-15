/**
 * Unit tests for the Agent Service
 *
 * Tests the executePrompt pipeline including:
 * - Credit budget checking and rejection
 * - Tenant isolation (only workspace's own connectors)
 * - Context fetching from running apps
 * - Handling stopped/unavailable apps
 * - LLM call and credit deduction
 */

import { executePrompt, callLLM, CreditExceededError } from '../../../src/services/agentService';
import * as creditService from '../../../src/services/creditService';
import * as connectorService from '../../../src/services/connectorService';
import * as database from '../../../src/config/database';

// Mock dependencies
jest.mock('../../../src/services/creditService');
jest.mock('../../../src/services/connectorService');
jest.mock('../../../src/config/database');
jest.mock('../../../src/config/env', () => ({
  env: {
    LLM_API_KEY: '',
    LLM_API_URL: 'https://api.openai.com/v1',
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://localhost/test',
    JWT_SECRET: 'test-secret',
    PORT: 3000,
    DOCKER_SOCKET_PATH: '/var/run/docker.sock',
    DOMAIN: 'shoalai.cloud',
    ACME_EMAIL: 'admin@shoalai.cloud',
    BACKUP_ENCRYPTION_KEY: '',
  },
}));

const mockCheckBudget = creditService.checkBudget as jest.MockedFunction<typeof creditService.checkBudget>;
const mockDeductCredits = creditService.deductCredits as jest.MockedFunction<typeof creditService.deductCredits>;
const mockGetWorkspaceConnectors = connectorService.getWorkspaceConnectors as jest.MockedFunction<typeof connectorService.getWorkspaceConnectors>;
const mockCreateConnectorInstance = connectorService.createConnectorInstance as jest.MockedFunction<typeof connectorService.createConnectorInstance>;
const mockQuery = database.query as jest.MockedFunction<typeof database.query>;

describe('AgentService', () => {
  const workspaceId = '550e8400-e29b-41d4-a716-446655440000';
  const userId = '660e8400-e29b-41d4-a716-446655440001';
  const message = 'Show my recent deals';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('executePrompt', () => {
    it('should reject with 429 when credit budget is exceeded', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: false,
        used: 100000,
        limit: 100000,
        remaining: 0,
      });

      await expect(executePrompt(workspaceId, userId, message)).rejects.toThrow(CreditExceededError);

      try {
        await executePrompt(workspaceId, userId, message);
      } catch (error) {
        expect(error).toBeInstanceOf(CreditExceededError);
        expect((error as CreditExceededError).statusCode).toBe(429);
      }
    });

    it('should fetch only connectors belonging to the workspace (tenant isolation)', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: true,
        used: 1000,
        limit: 100000,
        remaining: 99000,
      });

      mockGetWorkspaceConnectors.mockResolvedValue([]);

      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      } as any);

      mockDeductCredits.mockResolvedValue(undefined);

      // Audit log insert
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      await executePrompt(workspaceId, userId, message);

      expect(mockGetWorkspaceConnectors).toHaveBeenCalledWith(workspaceId);
      expect(mockGetWorkspaceConnectors).toHaveBeenCalledTimes(1);
    });

    it('should fetch context from running app connectors', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: true,
        used: 1000,
        limit: 100000,
        remaining: 99000,
      });

      const mockConnectorRecord: connectorService.ConnectorRecord = {
        id: 'conn-1',
        workspace_id: workspaceId,
        app_instance_id: 'app-inst-1',
        connector_type: 'twenty',
        credentials: { apiKey: 'test-key' },
        base_url: 'http://twenty:3000',
        status: 'active',
        registered_at: new Date().toISOString(),
      };

      mockGetWorkspaceConnectors.mockResolvedValue([mockConnectorRecord]);

      // App instances query - return running app
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'app-inst-1', app_name: 'twenty', status: 'running' }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const mockConnector = {
        getSchema: jest.fn().mockResolvedValue({
          appName: 'twenty',
          version: '1.0.0',
          entities: [{ name: 'deals', description: 'Sales deals', fields: [] }],
        }),
        getRecentEvents: jest.fn().mockResolvedValue([
          { id: 'evt-1', type: 'deal_created', entity: 'deals', timestamp: new Date().toISOString(), data: {} },
        ]),
        query: jest.fn(),
      };

      mockCreateConnectorInstance.mockReturnValue(mockConnector as any);
      mockDeductCredits.mockResolvedValue(undefined);

      // Audit log insert
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const result = await executePrompt(workspaceId, userId, message);

      expect(mockCreateConnectorInstance).toHaveBeenCalledWith(mockConnectorRecord);
      expect(mockConnector.getSchema).toHaveBeenCalled();
      expect(mockConnector.getRecentEvents).toHaveBeenCalled();
      expect(result.sources).toContain('twenty');
      expect(result.tokens_used).toBeGreaterThan(0);
      expect(result.response).toBeTruthy();
    });

    it('should include note for stopped apps instead of fetching data', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: true,
        used: 1000,
        limit: 100000,
        remaining: 99000,
      });

      const mockConnectorRecord: connectorService.ConnectorRecord = {
        id: 'conn-1',
        workspace_id: workspaceId,
        app_instance_id: 'app-inst-1',
        connector_type: 'chatwoot',
        credentials: { token: 'test-token' },
        base_url: 'http://chatwoot:3000',
        status: 'active',
        registered_at: new Date().toISOString(),
      };

      mockGetWorkspaceConnectors.mockResolvedValue([mockConnectorRecord]);

      // App instances query - return stopped app
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'app-inst-1', app_name: 'chatwoot', status: 'stopped' }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      mockDeductCredits.mockResolvedValue(undefined);

      // Audit log insert
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const result = await executePrompt(workspaceId, userId, message);

      // Should NOT call createConnectorInstance for stopped app
      expect(mockCreateConnectorInstance).not.toHaveBeenCalled();
      // Should not list stopped app in sources
      expect(result.sources).not.toContain('chatwoot');
      // Response should mention unavailable apps
      expect(result.response).toContain('unavailable');
    });

    it('should deduct credits after successful LLM call', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: true,
        used: 1000,
        limit: 100000,
        remaining: 99000,
      });

      mockGetWorkspaceConnectors.mockResolvedValue([]);

      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'SELECT',
        rowCount: 0,
        oid: 0,
        fields: [],
      } as any);

      mockDeductCredits.mockResolvedValue(undefined);

      // Audit log insert
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const result = await executePrompt(workspaceId, userId, message);

      expect(mockDeductCredits).toHaveBeenCalledWith(workspaceId, expect.any(Number));
      expect(result.tokens_used).toBeGreaterThan(0);
    });

    it('should handle connector fetch errors gracefully', async () => {
      mockCheckBudget.mockResolvedValue({
        allowed: true,
        used: 1000,
        limit: 100000,
        remaining: 99000,
      });

      const mockConnectorRecord: connectorService.ConnectorRecord = {
        id: 'conn-1',
        workspace_id: workspaceId,
        app_instance_id: 'app-inst-1',
        connector_type: 'twenty',
        credentials: { apiKey: 'test-key' },
        base_url: 'http://twenty:3000',
        status: 'active',
        registered_at: new Date().toISOString(),
      };

      mockGetWorkspaceConnectors.mockResolvedValue([mockConnectorRecord]);

      // App instances query - running
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'app-inst-1', app_name: 'twenty', status: 'running' }],
        command: 'SELECT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      const mockConnector = {
        getSchema: jest.fn().mockRejectedValue(new Error('Connection refused')),
        getRecentEvents: jest.fn(),
        query: jest.fn(),
      };

      mockCreateConnectorInstance.mockReturnValue(mockConnector as any);
      mockDeductCredits.mockResolvedValue(undefined);

      // Audit log insert
      mockQuery.mockResolvedValueOnce({
        rows: [],
        command: 'INSERT',
        rowCount: 1,
        oid: 0,
        fields: [],
      } as any);

      // Should not throw - connector errors are handled gracefully
      const result = await executePrompt(workspaceId, userId, message);

      expect(result.response).toBeTruthy();
      expect(result.sources).not.toContain('twenty');
    });
  });

  describe('callLLM', () => {
    it('should return simulated response when no API key is configured', async () => {
      const context = {
        systemPrompt: 'You are an assistant.',
        appSchemas: [
          { appName: 'twenty', version: '1.0.0', entities: [] },
        ],
        appData: [],
        unavailableApps: [],
        userMessage: 'Show my deals',
      };

      const result = await callLLM(context);

      expect(result.response).toContain('twenty');
      expect(result.response).toContain('Show my deals');
      expect(result.tokensUsed).toBeGreaterThan(0);
    });

    it('should include unavailable apps in simulated response', async () => {
      const context = {
        systemPrompt: 'You are an assistant.',
        appSchemas: [],
        appData: [],
        unavailableApps: [{ appName: 'chatwoot', reason: 'App is stopped' }],
        userMessage: 'Show my conversations',
      };

      const result = await callLLM(context);

      expect(result.response).toContain('chatwoot');
      expect(result.response).toContain('unavailable');
      expect(result.tokensUsed).toBeGreaterThan(0);
    });
  });
});
