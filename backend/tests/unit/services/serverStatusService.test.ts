import { ServerStatusService } from '../../../src/services/serverStatusService';
import { HetznerConnector } from '../../../src/connectors/hetznerConnector';

// Mock database module
jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

import { query } from '../../../src/config/database';

const mockQuery = query as jest.MockedFunction<typeof query>;

describe('ServerStatusService', () => {
  let service: ServerStatusService;
  let mockHetznerConnector: jest.Mocked<HetznerConnector>;

  beforeEach(() => {
    jest.clearAllMocks();

    mockHetznerConnector = {
      createServer: jest.fn(),
      getServer: jest.fn(),
      deleteServer: jest.fn(),
      powerAction: jest.fn(),
    } as unknown as jest.Mocked<HetznerConnector>;

    service = new ServerStatusService(mockHetznerConnector);
  });

  /**
   * Helper: creates a mock server record with a recent updated_at so that
   * the 60-second cache threshold is NOT exceeded (no API call triggered).
   */
  function makeServerRecord(status: string) {
    return {
      id: 'server-1',
      workspace_id: 'ws-1',
      hetzner_server_id: 100,
      server_name: 'test-server',
      ipv4_address: '1.2.3.4',
      ipv6_address: '::1',
      server_type: 'cx22',
      status,
      location: 'nbg1',
      error_output: null,
      retry_count: 0,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: new Date(Date.now() - 10_000).toISOString(), // 10s ago — fresh cache
    };
  }

  describe('Status → readiness indicator mappings (Requirements 4.3, 4.4)', () => {
    it('"running" → deploymentReady: true, statusMessage about ready', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('running')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(true);
      expect(result!.statusMessage.toLowerCase()).toContain('ready');
    });

    it('"initializing" → deploymentReady: false, statusMessage about preparing', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('initializing')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('prepared');
    });

    it('"provisioning" → deploymentReady: false, statusMessage about preparing', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('provisioning')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('prepared');
    });

    it('"stopping" → deploymentReady: false, statusMessage about unavailable', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('stopping')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('unavailable');
    });

    it('"off" → deploymentReady: false, statusMessage about unavailable', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('off')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('unavailable');
    });

    it('"deleting" → deploymentReady: false, statusMessage about unavailable', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('deleting')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('unavailable');
    });

    it('"error" → deploymentReady: false, statusMessage about error', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [makeServerRecord('error')],
        rowCount: 1,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-1');

      expect(result).not.toBeNull();
      expect(result!.deploymentReady).toBe(false);
      expect(result!.statusMessage.toLowerCase()).toContain('error');
    });
  });

  describe('No Server_Record returns null (Requirement 4.6)', () => {
    it('should return null when no server record exists for the workspace', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [],
        rowCount: 0,
        command: 'SELECT',
        oid: 0,
        fields: [],
      });

      const result = await service.getStatus('ws-nonexistent');

      expect(result).toBeNull();
      expect(mockHetznerConnector.getServer).not.toHaveBeenCalled();
    });
  });
});
