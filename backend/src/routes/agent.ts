/**
 * Agent Routes
 *
 * Provides the Shoal_Agent prompt endpoint for AI-powered
 * cross-app queries within a user's workspace.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { executePrompt } from '../services/agentService';
import { getWorkspaceById } from '../services/workspaceService';
import { ValidationError } from '../utils/errors';

const router = Router({ mergeParams: true });

// Authentication is applied globally in app.ts before these routes are reached

/**
 * POST /api/workspaces/:wsId/agent/prompt
 * Send a prompt to the Shoal_Agent.
 * The agent fetches context from active App_Connectors and generates a response.
 *
 * Request body: { message: string, conversation_id?: string }
 * Response: { response: string, sources: string[], tokens_used: number, actions?: [] }
 */
router.post('/prompt', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) {
      throw new ValidationError('Authentication required');
    }

    const { wsId } = req.params;
    if (!wsId) {
      throw new ValidationError('Workspace ID is required', { field: 'wsId' });
    }

    // Verify workspace ownership (tenant isolation)
    await getWorkspaceById(wsId, userId);

    const { message, conversation_id } = req.body;
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      throw new ValidationError('message is required and must be a non-empty string', {
        field: 'message',
      });
    }

    const result = await executePrompt(wsId, userId, message.trim(), conversation_id);

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
