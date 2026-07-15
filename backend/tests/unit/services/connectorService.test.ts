import {
  registerConnector,
  deregisterConnector,
  getWorkspaceConnectors,
  createConnectorInstance,
} from '../../../src/services/connectorService';
import { TwentyConnector } from '../../../src/connectors/twentyConnector';
import { ChatwootConnector } from '../../../src/connectors/chatwootConnector';
import { AppError } from '../../../src/utils/errors';

// Mock the database module
const mockQuery = jest.fn();
jest.mock('../../../src/config/database', () => ({
  query: (...args: unknown[]) => mockQuery(...args),
}));

describe('connectorService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('registerConnector', () => {
    const workspaceId = 'ws-uuid-123';
    const appInstanceId = 'app-uuid-456';
    const connectorType = 'twenty';
    const credentials = { apiKey: 'test-key-123' };
    const baseUrl = 'http://twenty-ws1:3000';

    it('should register a connector and return the record', async () => {
      const mockRecord = {
        id: 'conn-uuid-789',
        workspace_id: workspaceId,
        app_instance_id: appInstanceId,
        connector_type: 'twenty',
        credentials,
        base_url: baseUrl,
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };
      mockQuery.mockResolvedValue({ rows: [mockRecord], rowCount: 1 });

      const result = await registerConnector(workspaceId, appInstanceId, connectorType, credentials, baseUrl);

      expect(result).toEqual(mockRecord);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO app_connectors'),
        [workspaceId, appInstanceId, 'twenty', JSON.stringify(credentials), baseUrl]
      );
    });

    it('should normalize connector type to lowercase', async () => {
      const mockRecord = {
        id: 'conn-uuid-789',
        workspace_id: workspaceId,
        app_instance_id: appInstanceId,
        connector_type: 'twenty',
        credentials,
        base_url: baseUrl,
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };
      mockQuery.mockResolvedValue({ rows: [mockRecord], rowCount: 1 });

      await registerConnector(workspaceId, appInstanceId, 'Twenty', credentials, baseUrl);

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO app_connectors'),
        [workspaceId, appInstanceId, 'twenty', JSON.stringify(credentials), baseUrl]
      );
    });

    it('should register a chatwoot connector', async () => {
      const mockRecord = {
        id: 'conn-uuid-789',
        workspace_id: workspaceId,
        app_instance_id: appInstanceId,
        connector_type: 'chatwoot',
        credentials: { token: 'cw-token' },
        base_url: 'http://chatwoot-ws1:3000',
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };
      mockQuery.mockResolvedValue({ rows: [mockRecord], rowCount: 1 });

      const result = await registerConnector(
        workspaceId,
        appInstanceId,
        'chatwoot',
        { token: 'cw-token' },
        'http://chatwoot-ws1:3000'
      );

      expect(result.connector_type).toBe('chatwoot');
    });

    it('should throw VALIDATION_ERROR for missing workspaceId', async () => {
      await expect(
        registerConnector('', appInstanceId, connectorType, credentials, baseUrl)
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'Missing required connector fields',
      });
    });

    it('should throw VALIDATION_ERROR for missing appInstanceId', async () => {
      await expect(
        registerConnector(workspaceId, '', connectorType, credentials, baseUrl)
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'Missing required connector fields',
      });
    });

    it('should throw VALIDATION_ERROR for missing connectorType', async () => {
      await expect(
        registerConnector(workspaceId, appInstanceId, '', credentials, baseUrl)
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'Missing required connector fields',
      });
    });

    it('should throw VALIDATION_ERROR for missing baseUrl', async () => {
      await expect(
        registerConnector(workspaceId, appInstanceId, connectorType, credentials, '')
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'Missing required connector fields',
      });
    });

    it('should throw VALIDATION_ERROR for unsupported connector type', async () => {
      await expect(
        registerConnector(workspaceId, appInstanceId, 'unknownapp', credentials, baseUrl)
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: expect.stringContaining('Unsupported connector type'),
      });
    });
  });

  describe('deregisterConnector', () => {
    const workspaceId = 'ws-uuid-123';
    const appInstanceId = 'app-uuid-456';

    it('should delete the connector record', async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });

      await deregisterConnector(workspaceId, appInstanceId);

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM app_connectors'),
        [workspaceId, appInstanceId]
      );
    });

    it('should throw NOT_FOUND if no connector exists for the given params', async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

      await expect(
        deregisterConnector(workspaceId, appInstanceId)
      ).rejects.toMatchObject({
        code: 'NOT_FOUND',
        message: expect.stringContaining('Connector not found'),
      });
    });
  });

  describe('getWorkspaceConnectors', () => {
    const workspaceId = 'ws-uuid-123';

    it('should return all active connectors for a workspace', async () => {
      const mockConnectors = [
        {
          id: 'conn-1',
          workspace_id: workspaceId,
          app_instance_id: 'app-1',
          connector_type: 'twenty',
          credentials: { apiKey: 'key-1' },
          base_url: 'http://twenty-ws1:3000',
          status: 'active',
          registered_at: '2024-01-01T00:00:00Z',
        },
        {
          id: 'conn-2',
          workspace_id: workspaceId,
          app_instance_id: 'app-2',
          connector_type: 'chatwoot',
          credentials: { token: 'token-1' },
          base_url: 'http://chatwoot-ws1:3000',
          status: 'active',
          registered_at: '2024-01-02T00:00:00Z',
        },
      ];
      mockQuery.mockResolvedValue({ rows: mockConnectors, rowCount: 2 });

      const result = await getWorkspaceConnectors(workspaceId);

      expect(result).toHaveLength(2);
      expect(result[0].connector_type).toBe('twenty');
      expect(result[1].connector_type).toBe('chatwoot');
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("status = 'active'"),
        [workspaceId]
      );
    });

    it('should return an empty array when no connectors exist', async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

      const result = await getWorkspaceConnectors(workspaceId);

      expect(result).toEqual([]);
    });

    it('should only return active connectors (not inactive/error)', async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

      await getWorkspaceConnectors(workspaceId);

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("status = 'active'"),
        [workspaceId]
      );
    });
  });

  describe('createConnectorInstance', () => {
    it('should create a TwentyConnector for connector_type "twenty"', () => {
      const record = {
        id: 'conn-1',
        workspace_id: 'ws-1',
        app_instance_id: 'app-1',
        connector_type: 'twenty',
        credentials: { apiKey: 'key-1' },
        base_url: 'http://twenty-ws1:3000',
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };

      const instance = createConnectorInstance(record);

      expect(instance).toBeInstanceOf(TwentyConnector);
    });

    it('should create a ChatwootConnector for connector_type "chatwoot"', () => {
      const record = {
        id: 'conn-2',
        workspace_id: 'ws-1',
        app_instance_id: 'app-2',
        connector_type: 'chatwoot',
        credentials: { token: 'token-1' },
        base_url: 'http://chatwoot-ws1:3000',
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };

      const instance = createConnectorInstance(record);

      expect(instance).toBeInstanceOf(ChatwootConnector);
    });

    it('should throw VALIDATION_ERROR for unsupported connector type', () => {
      const record = {
        id: 'conn-3',
        workspace_id: 'ws-1',
        app_instance_id: 'app-3',
        connector_type: 'unknown',
        credentials: {},
        base_url: 'http://unknown:3000',
        status: 'active',
        registered_at: '2024-01-01T00:00:00Z',
      };

      expect(() => createConnectorInstance(record)).toThrow();
      try {
        createConnectorInstance(record);
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe('VALIDATION_ERROR');
      }
    });
  });
});
