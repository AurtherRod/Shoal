import type { KeyboardEvent } from "react";

export interface SuggestionCardProps {
  text: string;
  onClick: (text: string) => void;
}

export function SuggestionCard({ text, onClick }: SuggestionCardProps) {
  const handleClick = () => {
    onClick(text);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick(text);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className="
        border border-gray-200 rounded-xl p-4 bg-white
        cursor-pointer
        transition-all duration-200
        hover:shadow-sm hover:bg-gray-50
        focus:outline-none focus:ring-2 focus:ring-border-focus focus:ring-offset-2
      "
    >
      <p className="text-sm text-gray-700 leading-relaxed">{text}</p>
    </div>
  );
}
