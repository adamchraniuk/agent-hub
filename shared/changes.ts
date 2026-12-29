import type { Change } from "./types.ts";

type Edit = Pick<Change, "start" | "end" | "after">;

/** Applies edits whose offsets refer to the original text and do not overlap. */
export function applyChanges(text: string, changes: Edit[]): string {
  let result = "";
  let position = 0;
  for (const change of [...changes].sort((a, b) => a.start - b.start)) {
    result += text.slice(position, change.start) + change.after;
    position = change.end;
  }
  return result + text.slice(position);
}
