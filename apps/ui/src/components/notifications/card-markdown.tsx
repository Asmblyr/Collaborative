"use client";
import type { ReactNode } from "react";

const tokenPattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;

/**
 * Renders a strictly safe inline markdown subset (**bold**, *italic*, `code`, line breaks)
 * without HTML injection or arbitrary links.
 */
export function renderSafeCardText(text: string): ReactNode {
  const lines = text.split("\n");
  return lines.map((line, lineIndex) => {
    const parts = line.split(tokenPattern);
    return (
      <span key={lineIndex}>
        {lineIndex > 0 && <br />}
        {parts.map((part, partIndex) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong
                key={partIndex}
                className="font-semibold"
              >
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={partIndex}
                className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <em key={partIndex}>{part.slice(1, -1)}</em>;
          }
          return part;
        })}
      </span>
    );
  });
}
