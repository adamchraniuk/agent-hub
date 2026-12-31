import { say } from "./language.ts";
import { lookOf } from "./look.ts";
import type { Action, FloatingOffMessage, RunMessage } from "./messages.ts";
import { clamp, createOverlay, showOverlay } from "./overlay.ts";
import { isTextField } from "./selection.ts";

const STYLE = `
  :host { all: initial; }
  ${lookOf(".bar")}
  .bar { display: flex; gap: 2px; padding: 3px; background: var(--bg); border: 1px solid var(--edge); border-radius: var(--r2); box-shadow: var(--lift); }
  button { font: 13px/1.4 var(--font); color: var(--ink); padding: 4px 10px; border: 0; border-radius: var(--r1); background: none; cursor: pointer; }
  button:hover { background: var(--pick); }
  button:focus-visible { outline: var(--ring) solid var(--act); outline-offset: -2px; }
`;

const { host, root } = createOverlay("fixed");
const style = document.createElement("style");
style.textContent = STYLE;
const bar = document.createElement("div");
bar.className = "bar";
bar.append(actionButton(say("Popraw", "Correct"), "correct"), actionButton(say("Przetłumacz", "Translate"), "translate"));
root.append(style, bar);

function selectedText(): string {
  const active = document.activeElement;
  if (isTextField(active) && active.selectionStart !== null && active.selectionEnd !== null) {
    return active.value.slice(active.selectionStart, active.selectionEnd);
  }
  return getSelection()?.toString() ?? "";
}

function actionButton(label: string, action: Action): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const message: RunMessage = { type: "wa:run", action, selectionText: selectedText() };
    host.remove();
    void chrome.runtime.sendMessage(message);
  });
  return button;
}

function onMouseUp(event: MouseEvent): void {
  if (!event.isTrusted || event.button !== 0 || event.composedPath().includes(host)) return;
  const { clientX, clientY } = event;
  // The browser clears an old selection only after mouseup.
  setTimeout(() => {
    if (selectedText().trim() === "") {
      host.remove();
      return;
    }
    host.style.left = `${clamp(clientX, 182, innerWidth)}px`;
    host.style.top = `${clamp(clientY + 12, 36, innerHeight)}px`;
    showOverlay(host, document.activeElement === document.body ? getSelection()?.anchorNode : document.activeElement);
  });
}

function hide(event: Event): void {
  if (!event.composedPath().includes(host)) host.remove();
}

document.addEventListener("mouseup", onMouseUp, true);
document.addEventListener("mousedown", hide, true);
document.addEventListener("keydown", hide, true);
document.addEventListener("scroll", hide, true);

chrome.runtime.onMessage.addListener((message: FloatingOffMessage) => {
  if (message?.type !== "wa:floating-off") return;
  host.remove();
  document.removeEventListener("mouseup", onMouseUp, true);
});
