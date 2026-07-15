import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { useChatStore } from '@/stores/chatStore';
import { validateAgentPrompt } from '@/lib/validators';
import { CONFIG } from '@/lib/constants';
import type { ChatMessage } from '@/types/api';

/**
 * Agent Chat Page — Integration-level property tests
 *
 * These tests validate that Property 13 (message history bounded at 100)
 * and Property 14 (agent prompt input validation) work together correctly
 * in the context of the Agent Chat interface.
 *
 * **Validates: Requirements 8.1, 8.2**
 */

describe('Property 13: Agent message history bounded at 100 messages (Agent Chat context)', () => {
  beforeEach(() => {
    useChatStore.setState({ messages: [], isProcessing: false, creditExhausted: false });
  });

  it('interleaved user/agent messages never exceed the 100-message bound', () => {
    fc.assert(
      fc.property(
        // Simulate a realistic chat: alternating user and agent messages
        fc.integer({ min: 40, max: 150 }),
        (exchangeCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < exchangeCount; i++) {
            // User message
            useChatStore.getState().addMessage({
              id: `user-${i}`,
              role: 'user',
              content: `User prompt ${i}`,
              timestamp: Date.now() + i * 2,
            });
            // Agent response
            useChatStore.getState().addMessage({
              id: `agent-${i}`,
              role: 'agent',
              content: `Agent response ${i}`,
              sources: ['source-a'],
              timestamp: Date.now() + i * 2 + 1,
            });
          }

          const messages = useChatStore.getState().messages;
          expect(messages.length).toBeLessThanOrEqual(CONFIG.MAX_CHAT_MESSAGES);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('after overflow, messages maintain correct chronological order', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: CONFIG.MAX_CHAT_MESSAGES + 1, max: 200 }),
        (messageCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < messageCount; i++) {
            useChatStore.getState().addMessage({
              id: `msg-${i}`,
              role: i % 2 === 0 ? 'user' : 'agent',
              content: `Content ${i}`,
              timestamp: i, // Monotonically increasing
            });
          }

          const messages = useChatStore.getState().messages;

          // Verify chronological order is maintained
          for (let j = 1; j < messages.length; j++) {
            expect(messages[j].timestamp).toBeGreaterThan(messages[j - 1].timestamp);
          }
        }
      ),
      { numRuns: 50 }
    );
  });

  it('error messages count toward the 100-message limit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: CONFIG.MAX_CHAT_MESSAGES + 1, max: 150 }),
        (messageCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < messageCount; i++) {
            const msg: ChatMessage = {
              id: `err-${i}`,
              role: 'agent',
              content: 'Failed to get a response. Please try again.',
              timestamp: i,
              error: true,
            };
            useChatStore.getState().addMessage(msg);
          }

          const messages = useChatStore.getState().messages;
          expect(messages.length).toBe(CONFIG.MAX_CHAT_MESSAGES);
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe('Property 14: Agent prompt input validation (Agent Chat context)', () => {
  it('only valid prompts (non-empty after trim, ≤2000 chars) are accepted', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 2500 }),
        (input) => {
          const result = validateAgentPrompt(input);
          const trimmed = input.trim();

          if (trimmed.length === 0) {
            expect(result.valid).toBe(false);
          } else if (trimmed.length > CONFIG.MAX_PROMPT_LENGTH) {
            expect(result.valid).toBe(false);
          } else {
            expect(result.valid).toBe(true);
          }
        }
      ),
      { numRuns: 300 }
    );
  });

  it('prompts at the boundary length of 2000 chars are accepted', () => {
    fc.assert(
      fc.property(
        // Generate strings of exactly 2000 non-whitespace characters
        fc.stringOf(
          fc.char().filter((c) => c.trim().length > 0),
          { minLength: 2000, maxLength: 2000 }
        ),
        (prompt) => {
          const result = validateAgentPrompt(prompt);
          expect(result.valid).toBe(true);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('prompts with leading/trailing whitespace are validated on trimmed content', () => {
    fc.assert(
      fc.property(
        fc.tuple(
          // Whitespace padding
          fc.stringOf(fc.constantFrom(' ', '\t', '\n'), { minLength: 0, maxLength: 20 }),
          // Core content (non-empty, within bounds)
          fc.stringOf(fc.char().filter((c) => c.trim().length > 0), {
            minLength: 1,
            maxLength: 100,
          }),
          fc.stringOf(fc.constantFrom(' ', '\t', '\n'), { minLength: 0, maxLength: 20 }),
        ),
        ([leadingWs, content, trailingWs]) => {
          const prompt = `${leadingWs}${content}${trailingWs}`;
          const result = validateAgentPrompt(prompt);
          // The trimmed content is non-empty and ≤ 2000, so should be valid
          expect(result.valid).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('validated prompts can be added to chat store as user messages', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 2000 }).filter((s) => s.trim().length > 0),
        (validPrompt) => {
          useChatStore.setState({ messages: [] });

          // Validate first (as the UI would)
          const result = validateAgentPrompt(validPrompt);
          expect(result.valid).toBe(true);

          // Add to chat store (as the page does after validation passes)
          useChatStore.getState().addMessage({
            id: 'user-msg',
            role: 'user',
            content: validPrompt,
            timestamp: Date.now(),
          });

          const messages = useChatStore.getState().messages;
          expect(messages.length).toBe(1);
          expect(messages[0].content).toBe(validPrompt);
          expect(messages[0].role).toBe('user');
        }
      ),
      { numRuns: 100 }
    );
  });
});
