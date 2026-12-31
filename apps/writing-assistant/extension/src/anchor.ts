import { applyChanges } from "../../shared/changes.ts";
import { joinSegments, withOriginalSpacing } from "../../shared/segments.ts";
import { MAX_SEGMENTS, type Change } from "../../shared/types.ts";
import { say } from "./language.ts";
import { isTextField, sameCharacters } from "./selection.ts";

/** The selected part of one text node, with the whole text of the node at the time of the click. */
type Part = { node: Text; start: number; end: number; data: string };

export type Anchor =
  | {
      kind: "field";
      element: HTMLTextAreaElement | HTMLInputElement;
      start: number;
      end: number;
      value: string;
      text: string;
    }
  | { kind: "text"; part: Part; editable: HTMLElement; text: string }
  | { kind: "formatted"; parts: Part[]; gaps: string[]; segments: string[]; editable: HTMLElement; text: string }
  | { kind: "page"; range: Range; text: string; insideEditable: boolean };

export type Replacement = { text: string; segments?: string[] };

export function captureAnchor(): Anchor | undefined {
  const active = document.activeElement;
  if (isTextField(active) && active.selectionStart !== null && active.selectionEnd !== null) {
    const { selectionStart: start, selectionEnd: end, value } = active;
    if (start !== end) return { kind: "field", element: active, start, end, value, text: value.slice(start, end) };
  }

  const selection = getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
  const range = selection.getRangeAt(0).cloneRange();
  const text = selection.toString();
  const common = range.commonAncestorContainer;
  const commonElement = common instanceof HTMLElement ? common : common.parentElement;
  const page: Anchor = { kind: "page", range, text, insideEditable: commonElement?.isContentEditable ?? false };
  if (!commonElement?.isContentEditable) return page;

  const editable = editableRoot(commonElement);
  const { parts, gaps } = selectedParts(range);
  const [first] = parts;
  if (!first || parts.length > MAX_SEGMENTS) return page;
  if (parts.some(({ node }) => !node.parentElement?.isContentEditable)) return page;

  const segments = parts.map(({ start, end, data }) => data.slice(start, end));
  if (parts.length === 1 && segments[0] === text && !fillsInlineElement(first, editable)) {
    return { kind: "text", part: first, editable, text };
  }
  // Hidden or CSS-transformed text would differ from what the person sees selected.
  if (!sameCharacters(segments.join(""), text)) return page;
  return { kind: "formatted", parts, gaps, segments, editable, text: joinSegments(segments, gaps) };
}

function editableRoot(element: HTMLElement): HTMLElement {
  let root = element;
  while (root.parentElement?.isContentEditable) root = root.parentElement;
  return root;
}

/** Chrome's insertText removes a link or bold element when its whole text is replaced. */
function fillsInlineElement({ node, start, end, data }: Part, editable: HTMLElement): boolean {
  const parent = node.parentElement;
  if (!parent || parent === editable || start > 0 || end < data.length) return false;
  return getComputedStyle(parent).display.startsWith("inline");
}

function blockOf(node: Node): Element | null {
  let element = node.parentElement;
  while (element && getComputedStyle(element).display.startsWith("inline")) element = element.parentElement;
  return element;
}

function selectedParts(range: Range): { parts: Part[]; gaps: string[] } {
  const root = range.commonAncestorContainer;
  const nodes: Node[] = [];
  if (root instanceof Text) {
    nodes.push(root);
  } else {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (range.intersectsNode(node)) nodes.push(node);
    }
  }

  const parts: Part[] = [];
  const gaps: string[] = [];
  let gap = "";
  for (const node of nodes) {
    if (node instanceof HTMLBRElement) gap += "\n";
    if (!(node instanceof Text)) continue;
    const start = range.startContainer === node ? range.startOffset : 0;
    const end = range.endContainer === node ? range.endOffset : node.length;
    const text = node.data.slice(start, end);
    if (text === "") continue;
    if (text.trim() === "") {
      gap += " ";
      continue;
    }
    const previous = parts.at(-1);
    if (previous && !gap.includes("\n") && blockOf(previous.node) !== blockOf(node)) gap = "\n";
    gaps.push(previous ? gap : "");
    parts.push({ node, start, end, data: node.data });
    gap = "";
  }
  return { parts, gaps };
}

export function anchorSegments(anchor: Anchor): string[] | undefined {
  return anchor.kind === "formatted" ? anchor.segments : undefined;
}

export function correctedAnchor(anchor: Anchor, accepted: Change[]): Replacement {
  const segments = (anchorSegments(anchor) ?? [anchor.text]).map((segment, index) =>
    applyChanges(segment, accepted.filter((change) => change.segment === index)),
  );
  if (anchor.kind !== "formatted") return { text: segments[0] ?? "" };
  return { text: joinSegments(segments, anchor.gaps), segments };
}

export function anchorRect(anchor: Anchor | undefined): DOMRect {
  if (!anchor) return new DOMRect(16, 16, 0, 0);
  if (anchor.kind === "field") return anchor.element.getBoundingClientRect();
  if (anchor.kind === "page") return anchor.range.getBoundingClientRect();
  const parts = anchor.kind === "text" ? [anchor.part] : anchor.parts;
  const first = parts[0]!;
  const last = parts.at(-1)!;
  if (!first.node.isConnected || !last.node.isConnected) return anchor.editable.getBoundingClientRect();
  const range = document.createRange();
  range.setStart(first.node, Math.min(first.start, first.node.length));
  range.setEnd(last.node, Math.min(last.end, last.node.length));
  return range.getBoundingClientRect();
}

export function anchorNode(anchor: Anchor | undefined): Node | undefined {
  if (!anchor) return undefined;
  if (anchor.kind === "field") return anchor.element;
  if (anchor.kind === "page") return anchor.range.commonAncestorContainer;
  return anchor.editable;
}

export function canReplace(anchor: Anchor): boolean {
  if (anchor.kind === "field") return !anchor.element.readOnly && !anchor.element.disabled;
  return anchor.kind !== "page";
}

type Outcome = { replaced: true; undo?: () => boolean } | { replaced: false; problem: string };

const CHANGED: Outcome = { replaced: false, problem: say("Tekst się zmienił, uruchom ponownie.", "The text has changed. Run it again.") };

/** Replaces only when the whole field or every text node is as it was when the anchor was saved. */
export function replaceAnchor(anchor: Anchor, replacement: Replacement): Outcome {
  if (anchor.kind === "field") return replaceInField(anchor, withOriginalSpacing(anchor.text, replacement.text));
  if (anchor.kind === "text") return replaceInNode(anchor, withOriginalSpacing(anchor.text, replacement.text));
  if (anchor.kind === "formatted" && replacement.segments?.length === anchor.parts.length) {
    return replaceFormatted(anchor, replacement.segments);
  }
  return CHANGED;
}

function replaceInField(anchor: Extract<Anchor, { kind: "field" }>, text: string): Outcome {
  const { element, start, end, value } = anchor;
  if (!element.isConnected || element.value !== value || element.disabled || element.readOnly) return CHANGED;
  // Chrome's insertText would cut the text to maxlength without an error.
  if (element.maxLength >= 0 && value.length - (end - start) + text.length > element.maxLength) {
    return { replaced: false, problem: say(`Tekst jest za długi dla tego pola (limit ${element.maxLength} znaków).`, `The text is too long for this field (limit: ${element.maxLength} characters).`) };
  }
  element.focus();
  // A hidden field takes no focus, and insertText would write into the field that has it.
  if ((element.getRootNode() as Document | ShadowRoot).activeElement !== element) return CHANGED;
  element.setSelectionRange(start, end);
  // insertText keeps the page's own undo history and input events; setRangeText is the fallback.
  if (!document.execCommand("insertText", false, text) || element.value === value) {
    element.setRangeText(text, start, end, "end");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }
  return { replaced: true };
}

function replaceInNode(anchor: Extract<Anchor, { kind: "text" }>, text: string): Outcome {
  const { node, start, end, data } = anchor.part;
  if (!node.isConnected || node.data !== data) return CHANGED;
  anchor.editable.focus();
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  if (!document.execCommand("insertText", false, text)) {
    node.replaceData(start, end - start, text);
    notifyEditor(anchor.editable);
  }
  return { replaced: true };
}

/** Writes into the text nodes and leaves the elements around them alone, so links and bold stay as they are. */
function replaceFormatted(anchor: Extract<Anchor, { kind: "formatted" }>, segments: string[]): Outcome {
  const { parts, editable } = anchor;
  if (parts.some(({ node, data }) => !node.isConnected || node.data !== data)) return CHANGED;
  const written = parts.map(({ start, end, data }, index) => data.slice(0, start) + segments[index]! + data.slice(end));
  parts.forEach(({ node }, index) => (node.data = written[index]!));
  notifyEditor(editable);
  return {
    replaced: true,
    undo: () => {
      if (parts.some(({ node }, index) => !node.isConnected || node.data !== written[index])) return false;
      parts.forEach(({ node, data }) => (node.data = data));
      notifyEditor(editable);
      return true;
    },
  };
}

function notifyEditor(editable: HTMLElement): void {
  editable.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText" }));
}
