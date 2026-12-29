import { MAX_TEXT_LENGTH } from "../../shared/types.ts";
import { anchorSegments, captureAnchor } from "./anchor.ts";
import { Bubble } from "./bubble.ts";
import type { Action, RequestMessage, RequestReply, StartMessage } from "./messages.ts";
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
}

const LOADING: Record<Action, string> = { translate: "Tłumaczę…", correct: "Sprawdzam…" };

let currentRun = 0;
let bubble: Bubble | undefined;

async function start(action: Action, selectionText: string): Promise<void> {
  const run = ++currentRun;
  bubble?.close();
  const anchor = captureAnchor();
  const opened = new Bubble(anchor, () => {
    if (bubble === opened) bubble = undefined;
  });
  bubble = opened;

  if (!anchor || !sameCharacters(anchor.text, selectionText)) {
    opened.showError("Zaznaczenie się zmieniło, spróbuj ponownie.");
    return;
  }
  if (anchor.text.length > MAX_TEXT_LENGTH) {
    opened.showError(`Zaznaczenie ma ${anchor.text.length} znaków, a limit to ${MAX_TEXT_LENGTH}.`);
    return;
  }

  opened.showLoading(LOADING[action]);
  const message: RequestMessage = {
    type: "wa:request",
    action,
    request: { text: anchor.text, segments: anchorSegments(anchor), pageUrl: location.href.slice(0, 2000) },
  };
  let reply: RequestReply;
  try {
    reply = await chrome.runtime.sendMessage(message);
  } catch {
    reply = { ok: false, error: "Wtyczka została przeładowana. Odśwież stronę i spróbuj ponownie." };
  }
  if (run !== currentRun || bubble !== opened) return;
  if (!reply.ok) opened.showError(reply.error, reply.login);
  else if (reply.action === "translate") opened.showTranslation(reply.result);
  else opened.showCorrection(reply.result);
}
