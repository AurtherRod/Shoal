import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { CONFIG } from '@/lib/constants';
import { useChatStore } from '@/stores/chatStore';
import type { ChatMessage } from '@/types/api';

/**
 * **Validates: Requirements 8.1, 8.7**
 *
 * Property 13: Agent message history bounded at 100 messages
 * The visible message list SHALL never exceed 100 messages; when adding
 * a message that would exceed this limit, the oldest message SHALL be
 * removed first.
 */
describe('Property 13: Agent message history bounded at 100 messages', () => {
  beforeEach(() => {
    useChatStore.setState({ messages: [], isProcessing: false, creditExhausted: false });
  });

  it('message list never exceeds MAX_CHAT_MESSAGES for any number of additions', () => {
    fc.assert(
      fc.property(
        // Generate between 1 and 200 messages to cover overflow scenarios
        fc.integer({ min: 1, max: 200 }),
        (messageCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < messageCount; i++) {
            const msg: ChatMessage = {
              id: `msg-${i}`,
              role: i % 2 === 0 ? 'user' : 'agent',
              content: `Message ${i}`,
              timestamp: Date.now() + i,
            };
            useChatStore.getState().addMessage(msg);
          }

          const messages = useChatStore.getState().messages;
          expect(messages.length).toBeLessThanOrEqual(CONFIG.MAX_CHAT_MESSAGES);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('when messages exceed 100, oldest are removed and newest are retained', () => {
    fc.assert(
      fc.property(
        // Generate a count > 100 to always trigger overflow
        fc.integer({ min: CONFIG.MAX_CHAT_MESSAGES + 1, max: 250 }),
        (messageCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < messageCount; i++) {
            const msg: ChatMessage = {
              id: `msg-${i}`,
              role: 'user',
              content: `Content ${i}`,
              timestamp: i,
            };
            useChatStore.getState().addMessage(msg);
          }

          const messages = useChatStore.getState().messages;

          // Length should be exactly MAX_CHAT_MESSAGES
          expect(messages.length).toBe(CONFIG.MAX_CHAT_MESSAGES);

          // The newest message (last added) should be present
          const lastMsg = messages[messages.length - 1];
          expect(lastMsg.id).toBe(`msg-${messageCount - 1}`);

          // The oldest messages should have been removed
          // First message in store should be the one at index (messageCount - MAX_CHAT_MESSAGES)
          const firstMsg = messages[0];
          expect(firstMsg.id).toBe(`msg-${messageCount - CONFIG.MAX_CHAT_MESSAGES}`);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('adding one message to a full store removes exactly the oldest message', () => {
    fc.assert(
      fc.property(
        // Generate a unique new message content
        fc.string({ minLength: 1, maxLength: 50 }),
        (newContent) => {
          // Pre-fill the store with exactly MAX_CHAT_MESSAGES
          const initialMessages: ChatMessage[] = Array.from(
            { length: CONFIG.MAX_CHAT_MESSAGES },
            (_, i) => ({
              id: `initial-${i}`,
              role: 'user' as const,
              content: `Initial ${i}`,
              timestamp: i,
            })
          );
          useChatStore.setState({ messages: initialMessages });

          // Store the oldest message before adding
          const oldestBefore = useChatStore.getState().messages[0];

          // Add one new message
          const newMsg: ChatMessage = {
            id: 'new-msg',
            role: 'agent',
            content: newContent,
            timestamp: Date.now(),
          };
          useChatStore.getState().addMessage(newMsg);

          const messages = useChatStore.getState().messages;

          // Length should still be MAX_CHAT_MESSAGES
          expect(messages.length).toBe(CONFIG.MAX_CHAT_MESSAGES);

          // The oldest message should be gone
          expect(messages.find((m) => m.id === oldestBefore.id)).toBeUndefined();

          // The new message should be present at the end
          expect(messages[messages.length - 1].id).toBe('new-msg');
        }
      ),
      { numRuns: 50 }
    );
  });

  it('when count is at or below 100, no messages are removed', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: CONFIG.MAX_CHAT_MESSAGES }),
        (messageCount) => {
          useChatStore.setState({ messages: [] });

          for (let i = 0; i < messageCount; i++) {
            const msg: ChatMessage = {
              id: `msg-${i}`,
              role: 'user',
              content: `Content ${i}`,
              timestamp: i,
            };
            useChatStore.getState().addMessage(msg);
          }

          const messages = useChatStore.getState().messages;

          // All messages should be retained
          expect(messages.length).toBe(messageCount);

          // First message should still be the original first
          expect(messages[0].id).toBe('msg-0');
        }
      ),
      { numRuns: 50 }
    );
  });
});

/**
 * **Validates: Requirements 8.1, 8.7**
 *
 * Property 15: Chat session persistence across navigation
 * Message history persists in client state for session — Zustand store
 * retains state while tab is open. Messages persist across multiple
 * getState() calls and clearHistory resets them.
 */
describe('Property 15: Chat session persistence across navigation', () => {
  beforeEach(() => {
    useChatStore.setState({ messages: [], isProcessing: false, creditExhausted: false });
  });

  it('messages persist across multiple getState() reads (simulating navigation)', () => {
    fc.assert(
      fc.property(
        // Generate a sequence of messages to add
        fc.array(
          fc.record({
            role: fc.constantFrom('user' as const, 'agent' as const),
            content: fc.string({ minLength: 1, maxLength: 100 }),
          }),
          { minLength: 1, maxLength: 50 }
        ),
        (messageData) => {
          useChatStore.setState({ messages: [] });

          // Add messages
          const addedIds: string[] = [];
          messageData.forEach((data, i) => {
            const id = `persist-${i}`;
            addedIds.push(id);
            useChatStore.getState().addMessage({
              id,
              role: data.role,
              content: data.content,
              timestamp: Date.now() + i,
            });
          });

          // Simulate "navigating away and back" by reading state multiple times
          const readAfterNav1 = useChatStore.getState().messages;
          const readAfterNav2 = useChatStore.getState().messages;
          const readAfterNav3 = useChatStore.getState().messages;

          // All reads should return the same messages
          const expectedLength = Math.min(messageData.length, CONFIG.MAX_CHAT_MESSAGES);
          expect(readAfterNav1.length).toBe(expectedLength);
          expect(readAfterNav2.length).toBe(expectedLength);
          expect(readAfterNav3.length).toBe(expectedLength);

          // Content should be identical across reads
          expect(readAfterNav1).toEqual(readAfterNav2);
          expect(readAfterNav2).toEqual(readAfterNav3);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('clearHistory resets messages to empty', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            role: fc.constantFrom('user' as const, 'agent' as const),
            content: fc.string({ minLength: 1, maxLength: 50 }),
          }),
          { minLength: 1, maxLength: 30 }
        ),
        (messageData) => {
          useChatStore.setState({ messages: [] });

          // Add messages
          messageData.forEach((data, i) => {
            useChatStore.getState().addMessage({
              id: `clear-${i}`,
              role: data.role,
              content: data.content,
              timestamp: Date.now() + i,
            });
          });

          // Verify messages are present
          expect(useChatStore.getState().messages.length).toBeGreaterThan(0);

          // Clear history
          useChatStore.getState().clearHistory();

          // Messages should be empty
          expect(useChatStore.getState().messages).toEqual([]);
          expect(useChatStore.getState().creditExhausted).toBe(false);
        }
      ),
      { numRuns: 50 }
    );
  });

  it('messages added before and after clearHistory are independent', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        (beforeContent, afterContent) => {
          useChatStore.setState({ messages: [] });

          // Add a message
          useChatStore.getState().addMessage({
            id: 'before-clear',
            role: 'user',
            content: beforeContent,
            timestamp: 1,
          });

          expect(useChatStore.getState().messages.length).toBe(1);

          // Clear
          useChatStore.getState().clearHistory();
          expect(useChatStore.getState().messages.length).toBe(0);

          // Add new message after clear
          useChatStore.getState().addMessage({
            id: 'after-clear',
            role: 'agent',
            content: afterContent,
            timestamp: 2,
          });

          // Only the new message should exist
          const messages = useChatStore.getState().messages;
          expect(messages.length).toBe(1);
          expect(messages[0].id).toBe('after-clear');
          expect(messages[0].content).toBe(afterContent);
        }
      ),
      { numRuns: 50 }
    );
  });
});
