import type { ChatMode } from "../../stores/uiStore";

export interface ModeToggleProps {
  mode: ChatMode;
  onChange: (mode: ChatMode) => void;
}

const modes: { value: ChatMode; label: string }[] = [
  { value: "chat", label: "Chat" },
  { value: "agent", label: "Agent" },
];

export function ModeToggle({ mode, onChange }: ModeToggleProps) {
  return (
    <div
      className="inline-flex rounded-lg bg-gray-100 p-1"
      role="radiogroup"
      aria-label="Chat mode"
    >
      {modes.map(({ value, label }) => {
        const isActive = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onChange(value)}
            className={`
              rounded-md px-4 py-1.5 font-medium text-sm transition-colors
              ${
                isActive
                  ? "bg-accent text-white"
                  : "bg-transparent text-gray-600 hover:text-gray-900"
              }
            `.trim()}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
