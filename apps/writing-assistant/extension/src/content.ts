import { MAX_TEXT_LENGTH } from "../../shared/types.ts";
import { anchorSegments, captureAnchor } from "./anchor.ts";
import { Bubble } from "./bubble.ts";
import { say } from "./language.ts";
import type { Action, CancelMessage, RequestMessage, RequestReply, StartMessage } from "./messages.ts";
import { sameCharacters } from "./selection.ts";

declare global {
  var __writingAssistantLoaded: boolean | undefined;
}

// The service worker injects this file on every click; the listener must be added once per frame.
if (!globalThis.__writingAssistantLoaded) {
  globalThis.__writingAssistantLoaded = true;
  chrome.runtime.onMessage.addListener((message: StartMessage) => {
    if (message?.type === "wa:start") void start(message.action, message.selectionText);
  });
  addEventListener("pagehide", () => bubble?.close());
}

const LOADING: Record<Action, string> = { translate: say("Tłumaczę…", "Translating…"), correct: say("Sprawdzam…", "Checking…") };

function cancel(): void {
  const message: CancelMessage = { type: "wa:cancel" };
  // After a reload of the extension there is nobody to tell.
  try {
    void chrome.runtime.sendMessage(message).catch(() => undefined);
  } catch {}
}

let currentRun = 0;
let bubble: Bubble | undefined;

async function start(action: Action, selectionText: string): Promise<void> {
  const run = ++currentRun;
  bubble?.close();
  const anchor = captureAnchor();
  let waiting = false;
  const opened = new Bubble(anchor, () => {
    if (bubble === opened) bubble = undefined;
    if (waiting) cancel();
  });
  bubble = opened;

  if (!anchor || !sameCharacters(anchor.text, selectionText)) {
    opened.showError(say("Zaznaczenie się zmieniło, spróbuj ponownie.", "The selection has changed. Try again."));
    return;
  }
  if (anchor.text.length > MAX_TEXT_LENGTH) {
    opened.showError(say(`Zaznaczenie ma ${anchor.text.length} znaków, a limit to ${MAX_TEXT_LENGTH}.`, `The selection has ${anchor.text.length} characters, and the limit is ${MAX_TEXT_LENGTH}.`));
    return;
  }

  opened.showLoading(LOADING[action]);
  const message: RequestMessage = {
    type: "wa:request",
    action,
    request: { text: anchor.text, segments: anchorSegments(anchor), pageHost: location.hostname },
  };
  let reply: RequestReply;
  try {
    waiting = true;
    reply = await chrome.runtime.sendMessage(message);
  } catch {
    reply = { ok: false, error: say("Wtyczka została przeładowana. Odśwież stronę i spróbuj ponownie.", "The extension was reloaded. Refresh the page and try again.") };
  }
  waiting = false;
  if (run !== currentRun || bubble !== opened) return;
  if (!reply.ok) opened.showError(reply.error, reply.login);
  else if (reply.action === "translate") opened.showTranslation(reply.result);
  else opened.showCorrection(reply.result);
}
