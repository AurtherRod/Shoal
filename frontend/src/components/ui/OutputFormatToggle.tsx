import type { OutputFormat } from "../../stores/uiStore";

const OUTPUT_FORMATS: OutputFormat[] = [
  "Auto",
  "PDF",
  "Doc",
  "Markdown",
  "Deck",
  "Sheet",
  "Website",
];

export interface OutputFormatToggleProps {
  selected: OutputFormat;
  onChange: (format: OutputFormat) => void;
}

export function OutputFormatToggle({
  selected,
  onChange,
}: OutputFormatToggleProps) {
  return (
    <div
      className="flex flex-row flex-wrap gap-2"
      role="radiogroup"
      aria-label="Output format"
    >
      {OUTPUT_FORMATS.map((format) => {
        const isSelected = format === selected;
        return (
          <button
            key={format}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onChange(format)}
            className={`
              rounded-full px-3 py-1
              text-sm font-medium
              transition-colors duration-150
              focus:outline-none focus:ring-2 focus:ring-border-focus focus:ring-offset-2 focus:ring-offset-bg-primary
              ${
                isSelected
                  ? "bg-accent text-white"
                  : "border border-gray-300 text-gray-600 bg-transparent hover:brightness-95"
              }
            `.trim()}
          >
            {format}
          </button>
        );
      })}
    </div>
  );
}
