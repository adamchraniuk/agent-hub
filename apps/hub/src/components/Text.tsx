import type { ReactNode } from "react";

const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part));

/** Paragraphs, lists and bold text. Everything else stays as the agent wrote it. */
export function Text({ text }: { text: string }) {
  const blocks: ({ list: string[] } | { line: string })[] = [];
  for (const line of text.split("\n")) {
    const item = /^\s*(?:[-*•]|\d+\.)\s+(.*)$/.exec(line)?.[1];
    const last = blocks.at(-1);
    if (item !== undefined) {
      if (last && "list" in last) last.list.push(item);
      else blocks.push({ list: [item] });
    } else if (line.trim()) blocks.push({ line });
  }
  return <>{blocks.map((b, i) => ("list" in b ? <ul key={i}>{b.list.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul> : <p key={i}>{inline(b.line)}</p>))}</>;
}
