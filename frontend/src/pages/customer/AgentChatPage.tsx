import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { useChatStore } from "@/stores/chatStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { useAuthStore } from "@/stores/authStore";
import { validateAgentPrompt } from "@/lib/validators";
import { CONFIG, ROUTES, API } from "@/lib/constants";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/EmptyState";
import type { ChatMessage, AgentResponse } from "@/types/api";

export default function AgentChatPage() {
  const workspace = useWorkspaceStore((s) => s.workspace);
  const token = useAuthStore((s) => s.token);
  const messages = useChatStore((s) => s.messages);
  const isProcessing = useChatStore((s) => s.isProcessing);
  const creditExhausted = useChatStore((s) => s.creditExhausted);
  const addMessage = useChatStore((s) => s.addMessage);

  const [inputValue, setInputValue] = useState("");
  const [validationError, setValidationError] = useState<string | undefined>();
  const [isSending, setIsSending] = useState(false);
  const [stoppedAppError, setStoppedAppError] = useState<string | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom on new messages or typing indicator
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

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
      setStoppedAppError(null);
      setIsSending(true);
      setLastPrompt(message);
      if (!promptOverride) {
        setInputValue("");
      }

      // Add user message to the store
      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: message,
        timestamp: Date.now(),
      };
      addMessage(userMessage);

      // Send with 60s timeout (agent-specific, different from default 30s API timeout)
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
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        const response = await fetch(
          `${baseUrl}${API.AGENT_PROMPT(workspace.id)}`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({ message }),
            signal: controller.signal,
          },
        );

        clearTimeout(timeoutId);

        if (response.status === 429) {
          useChatStore.setState({ creditExhausted: true });
          const errorMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: "agent",
            content: "Daily AI credit limit has been reached.",
            timestamp: Date.now(),
            error: true,
          };
          addMessage(errorMsg);
          return;
        }

        if (response.status === 401) {
          useAuthStore.getState().logout();
          window.location.href = "/login";
          return;
        }

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({}));
          const errorMessage =
            (errorBody as { error?: { message?: string } })?.error?.message ||
            "";

          // Check for stopped app error
          if (
            errorMessage.toLowerCase().includes("stopped") ||
            errorMessage.toLowerCase().includes("not running")
          ) {
            const appNameMatch = errorMessage.match(
              /app[:\s]+['"]?([a-zA-Z][\w-]*)['"]?/i,
            );
            const appName = appNameMatch?.[1] || "required app";
            setStoppedAppError(appName);
            const errorMsg: ChatMessage = {
              id: crypto.randomUUID(),
              role: "agent",
              content: `The app "${appName}" is stopped. Please start it from the Workspace view to continue.`,
              timestamp: Date.now(),
              error: true,
            };
            addMessage(errorMsg);
            return;
          }

          // Generic API error
          const errorMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: "agent",
            content:
              errorMessage || "Failed to get a response. Please try again.",
            timestamp: Date.now(),
            error: true,
          };
          addMessage(errorMsg);
          return;
        }

        // Success: parse and display agent response
        const data: AgentResponse = await response.json();
        const agentMessage: ChatMessage = {
          id: crypto.randomUUID(),
          role: "agent",
          content: data.response,
          sources: data.sources,
          timestamp: Date.now(),
        };
        addMessage(agentMessage);
      } catch (err) {
        clearTimeout(timeoutId);

        if (err instanceof DOMException && err.name === "AbortError") {
          setNetworkError("Request timed out. Please try again.");
        } else {
          setNetworkError(
            "Network error. Please check your connection and try again.",
          );
        }
      } finally {
        setIsSending(false);
      }
    },
    [inputValue, workspace, addMessage, token],
  );

  const handleRetry = useCallback(() => {
    if (lastPrompt) {
      setNetworkError(null);
      handleSend(lastPrompt);
    }
  }, [lastPrompt, handleSend]);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      handleSend();
    },
    [handleSend],
  );

  const handleInputChange = (value: string) => {
    setInputValue(value);
    if (validationError) {
      setValidationError(undefined);
    }
  };

  const sendDisabled = isSending || isProcessing || creditExhausted;
  const inputDisabled = creditExhausted;

  return (
    <div className="flex flex-col h-full max-h-[calc(100vh-8rem)]">
      {/* Credit exhausted banner */}
      {creditExhausted && (
        <div
          className="flex items-center gap-2 px-4 py-3 bg-status-error/10 border border-status-error/20 rounded-lg mb-4"
          role="alert"
          aria-live="assertive"
        >
          <svg
            className="h-5 w-5 text-status-error shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.27 16.5c-.77.833.192 2.5 1.732 2.5z"
            />
          </svg>
          <span className="text-sm text-status-error font-medium">
            Daily AI credit limit has been reached. You cannot send more prompts
            today.
          </span>
        </div>
      )}

      {/* Stopped app error */}
      {stoppedAppError && (
        <div
          className="flex items-center gap-2 px-4 py-3 bg-status-warning/10 border border-status-warning/20 rounded-lg mb-4"
          role="alert"
        >
          <svg
            className="h-5 w-5 text-status-warning shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.27 16.5c-.77.833.192 2.5 1.732 2.5z"
            />
          </svg>
          <span className="text-sm text-status-warning">
            The app &quot;{stoppedAppError}&quot; is stopped.{" "}
            <Link
              to={ROUTES.WORKSPACE}
              className="underline font-medium hover:opacity-80"
            >
              Go to Workspace to start it
            </Link>
          </span>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto space-y-4 pb-4 min-h-0">
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <EmptyState
              title="Ask the Agent anything about your deployed apps"
              description="Get insights, automate workflows, and manage your apps through natural conversation."
            />
          </div>
        ) : (
          messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
        )}

        {/* Typing indicator */}
        {isSending && (
          <div className="flex justify-start">
            <div className="bg-surface border border-border rounded-2xl rounded-bl-md px-4 py-3 max-w-[80%]">
              <TypingIndicator />
            </div>
          </div>
        )}

        {/* Network error with retry */}
        {networkError && (
          <div className="flex justify-center">
            <div className="flex items-center gap-3 px-4 py-2 bg-status-error/10 border border-status-error/20 rounded-lg">
              <span className="text-sm text-status-error">{networkError}</span>
              <Button variant="ghost" size="sm" onClick={handleRetry}>
                Retry
              </Button>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 pt-4 border-t border-border"
      >
        <div className="flex gap-3 items-start">
          <div className="flex-1">
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={
                creditExhausted
                  ? "Credit limit reached"
                  : "Type your message..."
              }
              disabled={inputDisabled}
              maxLength={CONFIG.MAX_PROMPT_LENGTH}
              className={`
                w-full px-4 py-2.5 rounded-lg
                bg-surface border border-border
                text-content-primary placeholder:text-content-muted
                transition-colors duration-150
                focus:outline-none focus:ring-2 focus:ring-border-focus focus:border-border-focus
                disabled:opacity-50 disabled:cursor-not-allowed
                ${validationError ? "border-status-error focus:ring-status-error" : ""}
              `.trim()}
              aria-label="Message input"
              aria-invalid={validationError ? true : undefined}
              aria-describedby={validationError ? "prompt-error" : undefined}
            />
            {validationError && (
              <p
                id="prompt-error"
                className="text-xs text-status-error mt-1"
                role="alert"
              >
                {validationError}
              </p>
            )}
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={sendDisabled}
            loading={isSending}
            aria-label="Send message"
          >
            Send
          </Button>
        </div>
        <div className="flex justify-end mt-1">
          <span className="text-xs text-content-muted">
            {inputValue.length}/{CONFIG.MAX_PROMPT_LENGTH}
          </span>
        </div>
      </form>
    </div>
  );
}

// --- Sub-components ---

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`
          max-w-[80%] rounded-2xl px-4 py-3
          ${
            isUser
              ? "bg-accent text-white rounded-br-md"
              : message.error
                ? "bg-status-error/10 border border-status-error/20 text-status-error rounded-bl-md"
                : "bg-surface border border-border text-content-primary rounded-bl-md"
          }
        `.trim()}
      >
        <p className="text-sm whitespace-pre-wrap break-words">
          {message.content}
        </p>

        {/* Data sources as labeled tags below agent response */}
        {message.sources && message.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-border/50">
            {message.sources.map((source, idx) => (
              <span
                key={idx}
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-accent/10 text-accent"
              >
                {source}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div
      className="flex items-center gap-1"
      aria-label="Agent is typing"
      role="status"
    >
      <span className="w-2 h-2 rounded-full bg-content-muted animate-bounce [animation-delay:0ms]" />
      <span className="w-2 h-2 rounded-full bg-content-muted animate-bounce [animation-delay:150ms]" />
      <span className="w-2 h-2 rounded-full bg-content-muted animate-bounce [animation-delay:300ms]" />
    </div>
  );
}
