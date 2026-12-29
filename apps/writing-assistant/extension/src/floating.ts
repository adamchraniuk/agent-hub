import { say } from "./language.ts";
import type { Action, FloatingOffMessage, RunMessage } from "./messages.ts";
import { clamp, createOverlay, showOverlay } from "./overlay.ts";
import { isTextField } from "./selection.ts";

const STYLE = `
  :host { all: initial; }
  .bar {
    display: flex; gap: 2px; padding: 3px; background: #fff; border: 1px solid #d0d5dd; border-radius: 8px;
    box-shadow: 0 4px 12px rgba(16, 24, 40, 0.18);
  }
  button {
    font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1d2433;
    padding: 4px 10px; border: 0; border-radius: 6px; background: none; cursor: pointer;
  }
  button:hover { background: #f2f4f7; }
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
