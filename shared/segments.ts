/** The whitespace around the segments in `text`, or undefined when `text` has anything else between them. */
export function gapsBetween(text: string, segments: string[]): string[] | undefined {
  const gaps: string[] = [];
  let position = 0;
  for (const segment of segments) {
    const start = text.indexOf(segment, position);
    if (start < 0) return undefined;
    gaps.push(text.slice(position, start));
    position = start + segment.length;
  }
  gaps.push(text.slice(position));
  return gaps.every((gap) => gap.trim() === "") ? gaps : undefined;
}

export function joinSegments(segments: string[], gaps: string[]): string {
  return segments.map((segment, index) => (gaps[index] ?? " ") + segment).join("") + (gaps[segments.length] ?? "");
}

export function sameShape(source: string[], result: string[]): boolean {
  return (
    source.length === result.length &&
    source.every((segment, index) => segment.trim() === "" || result[index]!.trim() !== "")
  );
}

/** Keeps the spaces and line breaks around the original, which the model may drop. */
export function withOriginalSpacing(original: string, result: string): string {
  const leading = original.match(/^\s*/)?.[0] ?? "";
  const trailing = original.trim() === "" ? "" : (original.match(/\s*$/)?.[0] ?? "");
  return `${leading}${result.trim()}${trailing}`;
}
