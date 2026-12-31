import type { StructuredTextItem } from "unpdf";

/** Without the marks "Woda 5 l" and "30 szt." of the next column become one text, and nobody can tell the quantity. */
export function textOf(items: StructuredTextItem[]): string {
  let text = "";
  let last: StructuredTextItem | undefined;
  for (const item of items) {
    if (!item.str.trim()) continue;
    const size = item.fontSize || 10;
    if (last) {
      const gap = item.x - (last.x + last.width);
      const sameRow = Math.abs(item.y - last.y) < size / 2 && gap > -size;
      text += !sameRow ? "\n" : gap > size * 0.9 ? " | " : gap > size * 0.1 && !/\s$/.test(text) ? " " : "";
    }
    text += item.str;
    last = item;
  }
  return text;
}
