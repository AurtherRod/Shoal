import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../config/database';
import { getWorkspaceById } from '../services/workspaceService';
import { ValidationError, NotFoundError } from '../utils/errors';

const router = Router({ mergeParams: true });

/**
 * GET /api/workspaces/:wsId/conversations
 * List all conversations for the current user in this workspace.
 * Returns them ordered by most recently updated.
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId } = req.params;
    if (!wsId) throw new ValidationError('Workspace ID is required');

    await getWorkspaceById(wsId, userId);

    const result = await query(
      `SELECT id, title, created_at, updated_at
       FROM conversations
       WHERE workspace_id = $1 AND user_id = $2
       ORDER BY updated_at DESC
       LIMIT 50`,
      [wsId, userId]
    );

    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/workspaces/:wsId/conversations
 * Create a new conversation.
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId } = req.params;
    if (!wsId) throw new ValidationError('Workspace ID is required');

    await getWorkspaceById(wsId, userId);

    const title = req.body.title || 'New Chat';

    const result = await query(
      `INSERT INTO conversations (workspace_id, user_id, title)
       VALUES ($1, $2, $3)
       RETURNING id, title, created_at, updated_at`,
      [wsId, userId, title]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspaces/:wsId/conversations/:convId/messages
 * Get all messages for a conversation.
 */
router.get('/:convId/messages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId, convId } = req.params;
    if (!wsId) throw new ValidationError('Workspace ID is required');
    if (!convId) throw new ValidationError('Conversation ID is required');

    await getWorkspaceById(wsId, userId);

    // Verify conversation belongs to user
    const convResult = await query(
      `SELECT id FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`,
      [convId, wsId, userId]
    );
    if (convResult.rows.length === 0) throw new NotFoundError('Conversation not found');

    const messages = await query(
      `SELECT id, role, content, sources, actions, tokens_used, created_at
       FROM conversation_messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC`,
      [convId]
    );

    res.json(messages.rows);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/workspaces/:wsId/conversations/:convId/messages
 * Add a message to a conversation (used to persist both user and agent messages).
 */
router.post('/:convId/messages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId, convId } = req.params;
    if (!wsId) throw new ValidationError('Workspace ID is required');
    if (!convId) throw new ValidationError('Conversation ID is required');

    await getWorkspaceById(wsId, userId);

    // Verify ownership
    const convResult = await query(
      `SELECT id FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`,
      [convId, wsId, userId]
    );
    if (convResult.rows.length === 0) throw new NotFoundError('Conversation not found');

    const { role, content, sources, actions, tokens_used } = req.body;
    if (!role || !content) {
      throw new ValidationError('role and content are required');
    }

    const result = await query(
      `INSERT INTO conversation_messages (conversation_id, role, content, sources, actions, tokens_used)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, role, content, sources, actions, tokens_used, created_at`,
      [convId, role, content, JSON.stringify(sources || []), JSON.stringify(actions || []), tokens_used || 0]
    );

    // Update conversation's updated_at and title (use first user message as title)
    const msgCount = await query(
      `SELECT COUNT(*) as cnt FROM conversation_messages WHERE conversation_id = $1`,
      [convId]
    );
    if (parseInt(msgCount.rows[0].cnt) === 1 && role === 'user') {
      // First message — set title from content (truncated)
      const title = content.length > 60 ? content.substring(0, 57) + '...' : content;
      await query(
        `UPDATE conversations SET title = $1, updated_at = NOW() WHERE id = $2`,
        [title, convId]
      );
    } else {
      await query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [convId]);
    }

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/workspaces/:wsId/conversations/:convId
 * Delete a conversation and all its messages.
 */
router.delete('/:convId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId;
    if (!userId) throw new ValidationError('Authentication required');

    const { wsId, convId } = req.params;
    if (!wsId) throw new ValidationError('Workspace ID is required');
    if (!convId) throw new ValidationError('Conversation ID is required');

    await getWorkspaceById(wsId, userId);

    const result = await query(
      `DELETE FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3 RETURNING id`,
      [convId, wsId, userId]
    );
    if (result.rows.length === 0) throw new NotFoundError('Conversation not found');

    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
