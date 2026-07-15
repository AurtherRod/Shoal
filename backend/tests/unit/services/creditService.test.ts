import { checkBudget, deductCredits, resetDaily } from '../../../src/services/creditService';
import * as database from '../../../src/config/database';

jest.mock('../../../src/config/database', () => ({
  query: jest.fn(),
}));

const mockQuery = database.query as jest.MockedFunction<typeof database.query>;

describe('creditService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const workspaceId = 'ws-123';

  describe('resetDaily', () => {
    it('should update rows where last_reset_date is before today', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);

      await resetDaily();

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE ai_credits'),
        expect.arrayContaining([expect.any(String)])
      );
    });

    it('should not error when no rows need reset', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);

      await resetDaily();

      expect(mockQuery).toHaveBeenCalledTimes(1);
    });
  });

  describe('checkBudget', () => {
    it('should return allowed: true when under daily limit', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 5000 }],
        rowCount: 1,
      } as any);

      const result = await checkBudget(workspaceId);

      expect(result).toEqual({
        allowed: true,
        used: 5000,
        limit: 100000,
        remaining: 95000,
      });
    });

    it('should return allowed: false when at daily limit', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 100000 }],
        rowCount: 1,
      } as any);

      const result = await checkBudget(workspaceId);

      expect(result).toEqual({
        allowed: false,
        used: 100000,
        limit: 100000,
        remaining: 0,
      });
    });

    it('should return allowed: false when over daily limit', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 120000 }],
        rowCount: 1,
      } as any);

      const result = await checkBudget(workspaceId);

      expect(result).toEqual({
        allowed: false,
        used: 120000,
        limit: 100000,
        remaining: 0,
      });
    });

    it('should create a default row if none exists via ensureCreditRow', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 0 }],
        rowCount: 1,
      } as any);

      const result = await checkBudget(workspaceId);

      expect(result).toEqual({
        allowed: true,
        used: 0,
        limit: 100000,
        remaining: 100000,
      });

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO ai_credits'),
        [workspaceId, 100000, expect.any(String)]
      );
    });

    it('should call resetDaily before checking budget', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 0 }],
        rowCount: 1,
      } as any);

      await checkBudget(workspaceId);

      const secondCall = mockQuery.mock.calls[1];
      expect(secondCall[0]).toContain('UPDATE ai_credits');
      expect(secondCall[0]).toContain('last_reset_date');
    });
  });

  describe('deductCredits', () => {
    it('should deduct tokens when under budget', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 5000 }],
        rowCount: 1,
      } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);

      await deductCredits(workspaceId, 1500);

      expect(mockQuery).toHaveBeenLastCalledWith(
        'UPDATE ai_credits SET used_today = used_today + $1 WHERE workspace_id = $2',
        [1500, workspaceId]
      );
    });

    it('should throw ResourceExhaustedError when at budget limit', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 100000 }],
        rowCount: 1,
      } as any);

      await expect(deductCredits(workspaceId, 500)).rejects.toMatchObject({
        code: 'RESOURCE_EXHAUSTED',
        message: 'Daily AI credit limit exceeded',
        details: {
          used: 100000,
          limit: 100000,
          remaining: 0,
        },
      });

      expect(mockQuery).toHaveBeenCalledTimes(3);
    });

    it('should throw ResourceExhaustedError when already over budget', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
      mockQuery.mockResolvedValueOnce({
        rows: [{ daily_limit: 100000, used_today: 150000 }],
        rowCount: 1,
      } as any);

      await expect(deductCredits(workspaceId, 100)).rejects.toMatchObject({
        code: 'RESOURCE_EXHAUSTED',
      });
    });
  });
});
