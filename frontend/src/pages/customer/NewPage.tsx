import { useUIStore } from "@/stores/uiStore";
import ChatPage from "./ChatPage";
import AgentPage from "./AgentPage";

export default function NewPage() {
  const chatMode = useUIStore((s) => s.chatMode);

  if (chatMode === "agent") {
    return <AgentPage />;
  }
  return <ChatPage />;
}
