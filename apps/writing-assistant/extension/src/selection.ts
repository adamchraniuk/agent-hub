/** Chrome's `selectionText`, a read from the page and a read node by node can differ in whitespace only. */
export function sameCharacters(a: string, b: string): boolean {
  return a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
}

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel"]);

export function isTextField(element: Element | null): element is HTMLTextAreaElement | HTMLInputElement {
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type);
}
