import { useState } from "react";

/**
 * Lightweight markdown renderer for agent responses.
 * Handles: code blocks, inline code, bold, italic, links, lists, headings.
 */
export function MarkdownRenderer({ content }: { content: string }) {
  const blocks = parseBlocks(content);
  return (
    <div className="text-sm leading-relaxed space-y-2">
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </div>
  );
}

interface ParsedBlock {
  type: "paragraph" | "code" | "heading" | "list";
  content: string;
  language?: string;
  level?: number;
  items?: string[];
}

function parseBlocks(text: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const lines = text.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Code block
    if (line.startsWith("```")) {
      const language = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: "code", content: codeLines.join("\n"), language });
      i++; // skip closing ```
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)/);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        content: headingMatch[2],
        level: headingMatch[1].length,
      });
      i++;
      continue;
    }

    // List items (collect consecutive)
    if (line.match(/^[-*]\s+/) || line.match(/^\d+\.\s+/)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].match(/^[-*]\s+/) || lines[i].match(/^\d+\.\s+/))
      ) {
        items.push(lines[i].replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push({ type: "list", content: "", items });
      continue;
    }

    // Empty line — skip
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Paragraph — collect until empty line or special block
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].startsWith("```") &&
      !lines[i].match(/^#{1,3}\s+/) &&
      !lines[i].match(/^[-*]\s+/) &&
      !lines[i].match(/^\d+\.\s+/)
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", content: paraLines.join("\n") });
    }
  }

  return blocks;
}

function Block({ block }: { block: ParsedBlock }) {
  switch (block.type) {
    case "code":
      return <CodeBlock code={block.content} language={block.language} />;
    case "heading":
      if (block.level === 1)
        return (
          <h3 className="text-base font-semibold text-content-primary mt-2">
            {renderInline(block.content)}
          </h3>
        );
      if (block.level === 2)
        return (
          <h4 className="text-sm font-semibold text-content-primary mt-1.5">
            {renderInline(block.content)}
          </h4>
        );
      return (
        <h5 className="text-sm font-medium text-content-primary mt-1">
          {renderInline(block.content)}
        </h5>
      );
    case "list":
      return (
        <ul className="list-disc list-inside space-y-0.5 text-content-primary">
          {block.items?.map((item, i) => (
            <li key={i} className="text-sm">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    case "paragraph":
    default:
      return (
        <p className="text-content-primary">{renderInline(block.content)}</p>
      );
  }
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group rounded-lg overflow-hidden border border-border bg-bg-secondary">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-bg-secondary border-b border-border">
        <span className="text-[10px] text-content-muted font-medium uppercase">
          {language || "code"}
        </span>
        <button
          onClick={handleCopy}
          className="text-[10px] text-content-muted hover:text-content-primary transition-colors flex items-center gap-1"
        >
          {copied ? (
            <>
              <svg
                className="w-3 h-3"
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
              Copied
            </>
          ) : (
            <>
              <svg
                className="w-3 h-3"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      {/* Code */}
      <pre className="overflow-x-auto p-3 text-xs leading-5 font-mono text-content-primary">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Renders inline markdown: **bold**, *italic*, `code`, [links](url)
 */
function renderInline(text: string): (string | JSX.Element)[] {
  const parts: (string | JSX.Element)[] = [];
  // Regex to match: **bold**, *italic*, `code`, [text](url)
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|\[(.+?)\]\((.+?)\))/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    // Text before match
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    if (match[2]) {
      // Bold
      parts.push(
        <strong key={key++} className="font-semibold">
          {match[2]}
        </strong>,
      );
    } else if (match[3]) {
      // Italic
      parts.push(
        <em key={key++} className="italic">
          {match[3]}
        </em>,
      );
    } else if (match[4]) {
      // Inline code
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-bg-secondary text-xs font-mono text-accent"
        >
          {match[4]}
        </code>,
      );
    } else if (match[5] && match[6]) {
      // Link
      parts.push(
        <a
          key={key++}
          href={match[6]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline hover:no-underline"
        >
          {match[5]}
        </a>,
      );
    }

    lastIndex = match.index + match[0].length;
  }

  // Remaining text
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}
