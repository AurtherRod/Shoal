import { create } from 'zustand';
import { apiClient, ApiClientError } from '@/lib/apiClient';
import { API, CONFIG } from '@/lib/constants';
import type { ChatMessage, AgentResponse } from '@/types/api';

interface ChatState {
  messages: ChatMessage[];
  isProcessing: boolean;
  creditExhausted: boolean;
  sendPrompt: (wsId: string, message: string) => Promise<void>;
  clearHistory: () => void;
  addMessage: (message: ChatMessage) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  isProcessing: false,
  creditExhausted: false,

  addMessage: (message) => {
    set((state) => {
      const updated = [...state.messages, message];
      // Keep max 100 messages, remove oldest when exceeded
      if (updated.length > CONFIG.MAX_CHAT_MESSAGES) {
        return { messages: updated.slice(-CONFIG.MAX_CHAT_MESSAGES) };
      }
      return { messages: updated };
    });
  },

  sendPrompt: async (wsId, message) => {
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: message,
      timestamp: Date.now(),
    };
    get().addMessage(userMessage);
    set({ isProcessing: true });

    try {
      const response = await apiClient.post<AgentResponse>(API.AGENT_PROMPT(wsId), {
        message,
      });
      const agentMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'agent',
        content: response.response,
        sources: response.sources,
        timestamp: Date.now(),
      };
      get().addMessage(agentMessage);
    } catch (err: unknown) {
      // Check if 429 (credit exhausted)
      if (err instanceof ApiClientError && err.status === 429) {
        set({ creditExhausted: true });
      }
      const errorMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'agent',
        content: 'Failed to get a response. Please try again.',
        timestamp: Date.now(),
        error: true,
      };
      get().addMessage(errorMessage);
    } finally {
      set({ isProcessing: false });
    }
  },

  clearHistory: () => {
    set({ messages: [], creditExhausted: false });
  },
}));
