import { useState } from "react";
import { Paperclip, ArrowUp } from "lucide-react";
import { OutputFormatToggle } from "@/components/ui/OutputFormatToggle";
import { ModeToggle } from "@/components/ui/ModeToggle";
import { SuggestionCard } from "@/components/ui/SuggestionCard";
import { DashboardWidgets } from "./DashboardWidgets";
import { useUIStore } from "@/stores/uiStore";
import type { ChatMode, OutputFormat } from "@/stores/uiStore";

const SUGGESTIONS = [
  "What apps are installed in my workspace?",
  "Research Trustopay competitors and summarize findings.",
  "Help me write a short product update email.",
  "Create a 5-slide investor pitch deck outline.",
];

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
}

export default function ChatPage() {
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);

  const chatMode = useUIStore((s) => s.chatMode);
  const outputFormat = useUIStore((s) => s.outputFormat);
  const setChatMode = useUIStore((s) => s.setChatMode);
  const setOutputFormat = useUIStore((s) => s.setOutputFormat);

  const handleSuggestionClick = (text: string) => {
    setInputValue(text);
  };

  const handleModeChange = (mode: ChatMode) => {
    setChatMode(mode);
  };

  const handleSend = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Show conversation thread if messages exist
  if (messages.length > 0) {
    return (
      <div className="flex flex-col items-center max-w-2xl mx-auto py-12 px-4">
        {/* Conversation thread */}
        <div className="w-full space-y-4 mb-8">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm ${
                  msg.role === "user"
                    ? "bg-accent text-white"
                    : "bg-gray-100 text-gray-900"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Input area at bottom */}
        <div className="w-full relative">
          <Paperclip className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Shoal anything..."
            className="w-full min-h-[56px] rounded-2xl border border-gray-200 px-12 py-4 text-base resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
            rows={1}
            aria-label="Chat input"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!inputValue.trim()}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
            aria-label="Send message"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Initial state — welcome screen
  return (
    <div className="flex flex-col max-w-4xl mx-auto py-8 px-4">
      {/* Dashboard widgets */}
      <DashboardWidgets />

      {/* Chat section */}
      <div className="flex flex-col items-center mt-10">
        {/* Title */}
        <h1 className="text-2xl font-bold text-gray-900 text-center">
          Shoal Chat
        </h1>
        <p className="text-base text-gray-500 text-center mt-2">
          Ask about your apps, plan, or ideas.
        </p>

        {/* Input area */}
        <div className="mt-8 relative w-full">
          <Paperclip className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Shoal anything..."
            className="w-full min-h-[56px] rounded-2xl border border-gray-200 px-12 py-4 text-base resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
            rows={1}
            aria-label="Chat input"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!inputValue.trim()}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
            aria-label="Send message"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>

        {/* Output format toggle */}
        <div className="mt-4 flex justify-center">
          <OutputFormatToggle
            selected={outputFormat}
            onChange={(format: OutputFormat) => setOutputFormat(format)}
          />
        </div>

        {/* Mode toggle */}
        <div className="mt-4 flex justify-center">
          <ModeToggle mode={chatMode} onChange={handleModeChange} />
        </div>

        {/* Suggestion cards */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
          {SUGGESTIONS.map((text) => (
            <SuggestionCard
              key={text}
              text={text}
              onClick={handleSuggestionClick}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
