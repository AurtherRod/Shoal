import { create } from 'zustand';
import { apiClient } from '@/lib/apiClient';
import { API, CONFIG } from '@/lib/constants';
import type { ChatMessage, Conversation, ConversationMessage } from '@/types/api';

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  isProcessing: boolean;
  isLoadingHistory: boolean;
  creditExhausted: boolean;
  workspaceId: string | null;

  // Actions
  loadConversations: (wsId: string) => Promise<void>;
  createConversation: (wsId: string) => Promise<string>;
  selectConversation: (wsId: string, convId: string) => Promise<void>;
  deleteConversation: (wsId: string, convId: string) => Promise<void>;
  addMessage: (message: ChatMessage) => void;
  persistMessage: (wsId: string, convId: string, message: ChatMessage) => Promise<void>;
  clearHistory: () => void;
}

function serverMsgToChat(msg: ConversationMessage): ChatMessage {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    sources: msg.sources?.length ? msg.sources : undefined,
    actions: msg.actions?.length ? msg.actions : undefined,
    timestamp: new Date(msg.created_at).getTime(),
  };
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messages: [],
  isProcessing: false,
  isLoadingHistory: false,
  creditExhausted: false,
  workspaceId: null,

  loadConversations: async (wsId) => {
    set({ workspaceId: wsId, isLoadingHistory: true });
    try {
      const convs = await apiClient.get<Conversation[]>(API.CONVERSATIONS(wsId));
      set({ conversations: convs, isLoadingHistory: false });
    } catch {
      set({ isLoadingHistory: false });
    }
  },

  createConversation: async (wsId) => {
    const conv = await apiClient.post<Conversation>(API.CONVERSATIONS(wsId), {});
    set((state) => ({
      conversations: [conv, ...state.conversations],
      activeConversationId: conv.id,
      messages: [],
      workspaceId: wsId,
    }));
    return conv.id;
  },

  selectConversation: async (wsId, convId) => {
    set({ activeConversationId: convId, messages: [], isLoadingHistory: true });
    try {
      const serverMsgs = await apiClient.get<ConversationMessage[]>(
        API.CONVERSATION_MESSAGES(wsId, convId)
      );
      const messages = serverMsgs.map(serverMsgToChat);
      set({ messages, isLoadingHistory: false });
    } catch {
      set({ isLoadingHistory: false });
    }
  },

  deleteConversation: async (wsId, convId) => {
    try {
      await apiClient.delete(API.CONVERSATION(wsId, convId));
      set((state) => {
        const conversations = state.conversations.filter((c) => c.id !== convId);
        const isActive = state.activeConversationId === convId;
        return {
          conversations,
          activeConversationId: isActive ? null : state.activeConversationId,
          messages: isActive ? [] : state.messages,
        };
      });
    } catch {
      // ignore
    }
  },

  addMessage: (message) => {
    set((state) => {
      const updated = [...state.messages, message];
      const trimmed =
        updated.length > CONFIG.MAX_CHAT_MESSAGES
          ? updated.slice(-CONFIG.MAX_CHAT_MESSAGES)
          : updated;
      return { messages: trimmed };
    });
  },

  persistMessage: async (wsId, convId, message) => {
    try {
      await apiClient.post(API.CONVERSATION_MESSAGES(wsId, convId), {
        role: message.role,
        content: message.content,
        sources: message.sources || [],
        actions: message.actions || [],
        tokens_used: 0,
      });
      // Update the conversation title in the list if it's the first user message
      const { conversations } = get();
      const conv = conversations.find((c) => c.id === convId);
      if (conv && conv.title === 'New Chat' && message.role === 'user') {
        const title = message.content.length > 60
          ? message.content.substring(0, 57) + '...'
          : message.content;
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === convId ? { ...c, title, updated_at: new Date().toISOString() } : c
          ),
        }));
      }
    } catch {
      // Non-critical — message is already shown in UI
    }
  },

  clearHistory: () => {
    set({ messages: [], activeConversationId: null, creditExhausted: false });
  },
}));
