import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { useChatStore } from "@/stores/chatStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useAuthStore } from "@/stores/authStore";
import { validateAgentPrompt } from "@/lib/validators";
import { CONFIG, ROUTES, API } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { MarkdownRenderer } from "@/components/ui/MarkdownRenderer";
import type {
  ChatMessage,
  AgentResponse,
  AgentAction,
  Conversation,
} from "@/types/api";

const SUGGESTIONS = [
  { text: "What apps can help me monitor uptime?", icon: "📡" },
  { text: "I need a place to take notes", icon: "📝" },
  { text: "How do I automate tasks?", icon: "⚡" },
  { text: "What's deployed in my workspace?", icon: "🚀" },
];

export default function AgentChatPage() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const fetchWorkspace = useWorkspaceStore((s) => s.fetchWorkspace);
  const token = useAuthStore((s) => s.token);

  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const messages = useChatStore((s) => s.messages);
  const isLoadingHistory = useChatStore((s) => s.isLoadingHistory);
  const creditExhausted = useChatStore((s) => s.creditExhausted);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const createConversation = useChatStore((s) => s.createConversation);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const deleteConversation = useChatStore((s) => s.deleteConversation);
  const addMessage = useChatStore((s) => s.addMessage);
  const persistMessage = useChatStore((s) => s.persistMessage);

  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState<string | undefined>();
  const [isSending, setIsSending] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!workspace) fetchWorkspace();
  }, [workspace, fetchWorkspace]);
  useEffect(() => {
    if (workspace?.id) loadConversations(workspace.id);
  }, [workspace?.id, loadConversations]);
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);
  useEffect(() => {
    textareaRef.current?.focus();
  }, [activeConversationId]);

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }
  }, []);

  const handleNewChat = useCallback(async () => {
    if (!workspace) return;
    await createConversation(workspace.id);
  }, [workspace, createConversation]);

  const handleSend = useCallback(
    async (promptOverride?: string) => {
      const message = (promptOverride ?? inputValue).trim();
      const validation = validateAgentPrompt(message);
      if (!validation.valid) {
        setValidationError(validation.error);
        return;
      }
      if (!workspace) return;

      setValidationError(undefined);
      setNetworkError(null);
      setIsSending(true);
      setLastPrompt(message);
      if (!promptOverride) {
        setInputValue("");
        if (textareaRef.current) textareaRef.current.style.height = "auto";
      }

      let convId = activeConversationId;
      if (!convId) {
        convId = await createConversation(workspace.id);
      }

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: message,
        timestamp: Date.now(),
      };
      addMessage(userMsg);
      persistMessage(workspace.id, convId, userMsg);

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        CONFIG.AGENT_TIMEOUT_MS,
      );

      try {
        const baseUrl = import.meta.env.VITE_API_BASE_URL || "";
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const response = await fetch(
          `${baseUrl}${API.AGENT_PROMPT(workspace.id)}`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({ message, conversation_id: convId }),
            signal: controller.signal,
          },
        );
        clearTimeout(timeoutId);

        if (response.status === 429) {
          useChatStore.setState({ creditExhausted: true });
          addMessage({
            id: crypto.randomUUID(),
            role: "agent",
            content: "Daily credit limit reached.",
            timestamp: Date.now(),
            error: true,
          });
          return;
        }
        if (response.status === 401) {
          useAuthStore.getState().logout();
          window.location.href = "/login";
          return;
        }
        if (!response.ok) {
          const b = await response.json().catch(() => ({}));
          addMessage({
            id: crypto.randomUUID(),
            role: "agent",
            content:
              (b as { error?: { message?: string } })?.error?.message ||
              "Something went wrong.",
            timestamp: Date.now(),
            error: true,
          });
          return;
        }

        const data: AgentResponse = await response.json();
        const agentMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: "agent",
          content: data.response,
          sources: data.sources,
          actions: data.actions,
          timestamp: Date.now(),
        };
        addMessage(agentMsg);
        persistMessage(workspace.id, convId, agentMsg);
      } catch (err) {
        clearTimeout(timeoutId);
        setNetworkError(
          err instanceof DOMException && err.name === "AbortError"
            ? "Request timed out."
            : "Network error.",
        );
      } finally {
        setIsSending(false);
        textareaRef.current?.focus();
      }
    },
    [
      inputValue,
      workspace,
      token,
      activeConversationId,
      addMessage,
      persistMessage,
      createConversation,
    ],
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      handleSend();
    },
    [handleSend],
  );
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );
  const handleInputChange = (v: string) => {
    setInputValue(v);
    if (validationError) setValidationError(undefined);
    resizeTextarea();
  };

  return (
    <div className="flex h-[calc(100vh-6.5rem)] rounded-2xl overflow-hidden border border-border bg-surface shadow-sm">
      {/* History Sidebar */}
      {showSidebar && (
        <aside className="w-72 border-r border-border bg-bg-primary flex flex-col shrink-0 hidden md:flex">
          <div className="p-4 border-b border-border">
            <button
              onClick={handleNewChat}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-sm font-medium shadow-sm hover:opacity-90 transition-opacity"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              New Chat
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {conversations.length === 0 && !isLoadingHistory && (
              <p className="text-center text-xs text-content-muted py-8">
                Your conversations will appear here
              </p>
            )}
            {conversations.map((conv) => (
              <ConversationItem
                key={conv.id}
                conv={conv}
                isActive={activeConversationId === conv.id}
                onSelect={() => {
                  if (workspace) selectConversation(workspace.id, conv.id);
                }}
                onDelete={() => {
                  if (workspace) deleteConversation(workspace.id, conv.id);
                }}
              />
            ))}
          </nav>
        </aside>
      )}

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-bg-primary">
        {/* Top bar */}
        <header className="flex items-center gap-3 h-14 px-4 border-b border-border bg-surface/50 shrink-0">
          <button
            onClick={() => setShowSidebar((v) => !v)}
            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-elevated transition-colors hidden md:block"
            aria-label="Toggle history"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
              />
            </svg>
          </button>
          <div className="flex items-center gap-2 flex-1">
            <div className="w-7 h-7 rounded-lg bg-accent flex items-center justify-center shadow-sm">
              <svg
                className="w-4 h-4 text-white"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                />
              </svg>
            </div>
            <span className="text-sm font-semibold text-content-primary">
              Shoal Agent
            </span>
          </div>
          {creditExhausted && (
            <span className="text-[11px] text-status-error bg-status-error/10 px-2 py-0.5 rounded-full font-medium">
              Limit reached
            </span>
          )}
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 min-h-0">
          {!activeConversationId && messages.length === 0 ? (
            <WelcomeScreen onSend={handleSend} disabled={isSending} />
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {isLoadingHistory && <LoadingDots />}
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {isSending && <AgentTyping />}
              {networkError && (
                <div className="flex justify-center">
                  <div className="flex items-center gap-3 px-4 py-2 glass rounded-xl">
                    <span className="text-sm text-status-error">
                      {networkError}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setNetworkError(null);
                        if (lastPrompt) handleSend(lastPrompt);
                      }}
                    >
                      Retry
                    </Button>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input */}
        <div className="shrink-0 border-t border-border bg-surface/80 backdrop-blur-sm px-4 md:px-8 py-4">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
            <div className="flex gap-3 items-end p-2 rounded-2xl border border-border bg-surface shadow-sm focus-within:ring-2 focus-within:ring-accent/20 focus-within:border-accent/40 transition-all">
              <textarea
                ref={textareaRef}
                value={inputValue}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  creditExhausted
                    ? "Credit limit reached"
                    : "Message Shoal Agent..."
                }
                disabled={creditExhausted}
                maxLength={CONFIG.MAX_PROMPT_LENGTH}
                rows={1}
                className="flex-1 px-3 py-2 bg-transparent text-sm text-content-primary placeholder:text-content-muted resize-none focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                aria-label="Message input"
              />
              <button
                type="submit"
                disabled={isSending || creditExhausted || !inputValue.trim()}
                className="shrink-0 w-8 h-8 rounded-xl bg-accent text-white flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed shadow-sm"
                aria-label="Send"
              >
                {isSending ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                    />
                  </svg>
                )}
              </button>
            </div>
            {validationError && (
              <p className="text-xs text-status-error mt-2 ml-3">
                {validationError}
              </p>
            )}
            <p className="text-[10px] text-content-muted mt-2 text-center">
              Enter to send · Shift+Enter for new line
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

// --- Sub-components ---

function ConversationItem({
  conv,
  isActive,
  onSelect,
  onDelete,
}: {
  conv: Conversation;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      onClick={onSelect}
      className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition-all text-sm ${
        isActive
          ? "bg-accent/10 text-accent shadow-sm"
          : "text-content-secondary hover:bg-surface hover:text-content-primary"
      }`}
    >
      <svg
        className="w-4 h-4 shrink-0 opacity-60"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z"
        />
      </svg>
      <span className="truncate flex-1 font-medium text-[13px]">
        {conv.title}
      </span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="opacity-0 group-hover:opacity-100 shrink-0 p-1 rounded-md text-content-muted hover:text-status-error hover:bg-status-error/10 transition-all"
        aria-label="Delete"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
      </button>
    </div>
  );
}

function WelcomeScreen({
  onSend,
  disabled,
}: {
  onSend: (msg: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-full max-w-xl mx-auto">
      <div className="w-16 h-16 rounded-2xl bg-accent flex items-center justify-center shadow-lg mb-5">
        <svg
          className="w-8 h-8 text-white"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z"
          />
        </svg>
      </div>
      <h2 className="text-xl font-semibold text-content-primary mb-2">
        How can I help?
      </h2>
      <p className="text-sm text-content-muted text-center mb-8 max-w-sm">
        I can recommend apps from the catalog, help manage deployments, and
        answer questions about your workspace.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
        {SUGGESTIONS.map(({ text, icon }) => (
          <button
            key={text}
            onClick={() => onSend(text)}
            disabled={disabled}
            className="flex items-start gap-3 text-left text-sm px-4 py-3.5 rounded-xl border border-border bg-surface hover:border-accent/30 hover:shadow-sm transition-all text-content-secondary disabled:opacity-50 group"
          >
            <span className="text-base mt-0.5">{icon}</span>
            <span className="group-hover:text-content-primary transition-colors">
              {text}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function AgentTyping() {
  return (
    <div className="flex gap-3 items-start">
      <div className="shrink-0 w-8 h-8 rounded-xl bg-accent flex items-center justify-center shadow-sm">
        <svg
          className="w-4 h-4 text-white"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
          />
        </svg>
      </div>
      <div className="bg-surface border border-border rounded-2xl rounded-tl-lg px-4 py-3 shadow-sm">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:0ms]" />
          <span className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:150ms]" />
          <span className="w-2 h-2 rounded-full bg-accent/60 animate-bounce [animation-delay:300ms]" />
        </div>
      </div>
    </div>
  );
}

function LoadingDots() {
  return (
    <div className="flex justify-center py-6">
      <span className="w-5 h-5 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
    </div>
  );
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[70%]">
          <div className="bg-accent text-white rounded-2xl rounded-br-lg px-4 py-3 shadow-sm">
            <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
              {message.content}
            </p>
          </div>
          <p className="text-[10px] text-content-muted mt-1.5 text-right pr-1">
            {formatTime(message.timestamp)}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-3 items-start">
      <div className="shrink-0 w-8 h-8 rounded-xl bg-accent flex items-center justify-center shadow-sm mt-0.5">
        <svg
          className="w-4 h-4 text-white"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
          />
        </svg>
      </div>
      <div className="flex-1 max-w-[80%]">
        <div
          className={`rounded-2xl rounded-tl-lg px-4 py-3 shadow-sm ${message.error ? "bg-status-error/5 border border-status-error/20" : "bg-surface border border-border"}`}
        >
          {message.error ? (
            <p className="text-sm text-status-error whitespace-pre-wrap break-words">
              {message.content}
            </p>
          ) : (
            <MarkdownRenderer content={message.content} />
          )}
          {message.actions && message.actions.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border/50">
              {message.actions.map((a, i) => (
                <ActionButton key={i} action={a} />
              ))}
            </div>
          )}
          {message.sources && message.sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-border/50">
              <span className="text-[10px] text-content-muted font-medium">
                Sources:
              </span>
              {message.sources.map((s, i) => (
                <span
                  key={i}
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-accent/10 text-accent"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <p className="text-[10px] text-content-muted mt-1.5 pl-1">
          {formatTime(message.timestamp)}
        </p>
      </div>
    </div>
  );
}

function ActionButton({ action }: { action: AgentAction }) {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const token = useAuthStore((s) => s.token);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [doneUrl, setDoneUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [deployStep, setDeployStep] = useState("");

  const execute = async () => {
    if (!workspace || !token) return;
    setLoading(true);
    setError(false);
    try {
      const baseUrl = import.meta.env.VITE_API_BASE_URL || "";
      if (action.type === "deploy") {
        setDeployStep("Pulling image...");
        await new Promise((r) => setTimeout(r, 800));
        setDeployStep("Creating container...");
        const r = await fetch(`${baseUrl}${API.APPS(workspace.id)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ app_name: action.app_name }),
        });
        if (r.status === 409) {
          setErrorMsg("Already installed");
          throw new Error("conflict");
        }
        if (!r.ok) throw new Error();
        const deployData = await r.json().catch(() => null);
        setDeployStep("Configuring network...");
        await new Promise((r) => setTimeout(r, 600));
        setDeployStep("Starting service...");
        await new Promise((r) => setTimeout(r, 500));
        setDeployStep("Ready!");
        if (deployData?.subdomain_url) {
          setDoneUrl(deployData.subdomain_url);
        }
      } else if (action.type === "start") {
        setDeployStep("Starting...");
        const r = await fetch(`${baseUrl}${API.APPS(workspace.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const apps: { id: string; app_name: string }[] = await r.json();
        const app = apps.find(
          (a) => a.app_name.toLowerCase() === action.app_name!.toLowerCase(),
        );
        if (app) {
          const sr = await fetch(
            `${baseUrl}${API.APP_RESTART(workspace.id, app.id)}`,
            { method: "POST", headers: { Authorization: `Bearer ${token}` } },
          );
          if (!sr.ok) throw new Error();
        }
      } else if (action.type === "stop") {
        setDeployStep("Stopping...");
        const r = await fetch(`${baseUrl}${API.APPS(workspace.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const apps: { id: string; app_name: string }[] = await r.json();
        const app = apps.find(
          (a) => a.app_name.toLowerCase() === action.app_name!.toLowerCase(),
        );
        if (app) {
          const sr = await fetch(
            `${baseUrl}${API.APP_STOP(workspace.id, app.id)}`,
            { method: "POST", headers: { Authorization: `Bearer ${token}` } },
          );
          if (!sr.ok) throw new Error();
        }
      } else if (action.type === "uninstall") {
        setDeployStep("Stopping service...");
        await new Promise((r) => setTimeout(r, 500));
        const r = await fetch(`${baseUrl}${API.APPS(workspace.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const apps: { id: string; app_name: string }[] = await r.json();
        const app = apps.find(
          (a) => a.app_name.toLowerCase() === action.app_name!.toLowerCase(),
        );
        if (app) {
          setDeployStep("Removing container...");
          await new Promise((r) => setTimeout(r, 400));
          setDeployStep("Cleaning up data...");
          const sr = await fetch(`${baseUrl}${API.APP(workspace.id, app.id)}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!sr.ok) throw new Error();
          setDeployStep("Releasing resources...");
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      setDone(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setDeployStep("");
    }
  };

  // Deploy/uninstall in-progress state with steps
  if (loading && (action.type === "deploy" || action.type === "uninstall")) {
    const isDestructive = action.type === "uninstall";
    return (
      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg animate-fade-in ${isDestructive ? "bg-status-error/5 border border-status-error/20" : "bg-accent/5 border border-accent/20"}`}
      >
        <span
          className={`w-3.5 h-3.5 border-2 rounded-full animate-spin shrink-0 ${isDestructive ? "border-status-error/30 border-t-status-error" : "border-accent/30 border-t-accent"}`}
        />
        <div className="flex flex-col">
          <span
            className={`text-xs font-medium ${isDestructive ? "text-status-error" : "text-accent"}`}
          >
            {deployStep || "Processing..."}
          </span>
          <span className="text-[10px] text-content-muted">
            {action.app_name}
          </span>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/10 text-accent">
        <span className="w-3 h-3 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
        {deployStep || "Processing..."}
      </span>
    );
  }

  if (done)
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-status-success/10 text-status-success">
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M5 13l4 4L19 7"
            />
          </svg>
          {action.type === "deploy"
            ? "Deployed ✓"
            : action.type === "uninstall"
              ? "Removed ✓"
              : action.type === "stop"
                ? "Stopped ✓"
                : "Started ✓"}
        </span>
        {doneUrl && (
          <a
            href={doneUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
            Open App
          </a>
        )}
      </div>
    );

  if (error)
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${errorMsg === "Already installed" ? "bg-status-warning/10 text-status-warning" : "bg-status-error/10 text-status-error hover:bg-status-error/20 cursor-pointer"}`}
        onClick={errorMsg === "Already installed" ? undefined : execute}
        role={errorMsg === "Already installed" ? undefined : "button"}
      >
        {errorMsg || "Failed — Retry"}
      </span>
    );

  if (action.type === "visit")
    return (
      <a
        href={action.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
          />
        </svg>
        {action.label}
      </a>
    );

  if (action.type === "navigate")
    return (
      <Link
        to={action.url || ROUTES.LITE_CATALOG}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 7l5 5m0 0l-5 5m5-5H6"
          />
        </svg>
        {action.label}
      </Link>
    );

  if (action.type === "uninstall" || action.type === "stop") {
    const isUninstall = action.type === "uninstall";
    return (
      <button
        onClick={execute}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-status-error/10 text-status-error hover:bg-status-error/20 transition-colors disabled:opacity-50"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          {isUninstall ? (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          ) : (
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z M10 9v6m4-6v6"
            />
          )}
        </svg>
        {action.label}
      </button>
    );
  }

  return (
    <button
      onClick={execute}
      disabled={loading}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent/10 text-accent hover:bg-accent/20 transition-colors disabled:opacity-50"
    >
      <svg
        className="w-3.5 h-3.5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 4v16m8-8H4"
        />
      </svg>
      {action.label}
    </button>
  );
}
