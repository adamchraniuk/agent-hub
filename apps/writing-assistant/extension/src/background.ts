import { RUN_HEADER, SERVER_URL, type CorrectResult, type ErrorBody, type TranslateResult } from "../../shared/types.ts";
import { LANGUAGE, say } from "./language.ts";
import type { Action, CancelMessage, FloatingOffMessage, RequestMessage, RequestReply, RunMessage, StartMessage } from "./messages.ts";

const MENU: Record<Action, string> = { translate: say("Przetłumacz (PL ↔ EN)", "Translate (PL ↔ EN)"), correct: say("Popraw", "Correct") };
const FLOATING_ID = "writing-assistant-floating";
const ALL_PAGES = { origins: ["http://*/*", "https://*/*"] };
// Below Chrome's 30 s limit for a fetch response in a service worker, above the server's 15 s model limit.
const FETCH_TIMEOUT_MS = 25_000;
const RETRY: Record<Action, string> = {
  translate: say("Nie udało się przetłumaczyć, spróbuj ponownie.", "The translation failed. Try again."),
  correct: say("Nie udało się poprawić, spróbuj ponownie.", "The correction failed. Try again."),
};

function isAction(value: unknown): value is Action {
  return value === "translate" || value === "correct";
}

async function createMenu(): Promise<void> {
  await chrome.contextMenus.removeAll();
  for (const action of ["correct", "translate"] as const) {
    chrome.contextMenus.create({ id: action, title: MENU[action], contexts: ["selection"] }, () => void chrome.runtime.lastError);
  }
}

// Chrome keeps the menu between runs, and the language of the browser may have changed since. After an update both
// events come at once, and the second `create` finds the item already there.
chrome.runtime.onStartup.addListener(createMenu);
chrome.runtime.onInstalled.addListener(async () => {
  await createMenu();
  // An extension update clears registered scripts but keeps the granted access.
  if (await chrome.permissions.contains(ALL_PAGES)) await registerFloating();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!isAction(info.menuItemId) || tab?.id === undefined) return;
  void run(info.menuItemId, tab.id, info.frameId ?? 0, info.selectionText ?? "");
});

chrome.action.onClicked.addListener(async (tab) => {
  // The first await has to be the request: Chrome accepts it only directly after the click.
  if (!(await chrome.permissions.request(ALL_PAGES))) return;
  const active = await chrome.scripting.getRegisteredContentScripts({ ids: [FLOATING_ID] });
  if (active.length > 0) await disableFloating();
  else await enableFloating(tab.id);
});

async function registerFloating(): Promise<void> {
  const active = await chrome.scripting.getRegisteredContentScripts({ ids: [FLOATING_ID] });
  if (active.length > 0) return;
  await chrome.scripting.registerContentScripts([
    { id: FLOATING_ID, js: ["dist/floating.js"], matches: ALL_PAGES.origins, allFrames: true, runAt: "document_idle" },
  ]);
}

async function enableFloating(tabId: number | undefined): Promise<void> {
  await registerFloating();
  if (tabId === undefined) return;
  await chrome.scripting
    .executeScript({ target: { tabId, allFrames: true }, files: ["dist/floating.js"] })
    .catch(() => undefined);
}

async function disableFloating(): Promise<void> {
  await chrome.scripting.unregisterContentScripts({ ids: [FLOATING_ID] });
  const off: FloatingOffMessage = { type: "wa:floating-off" };
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((tab) => tab.id !== undefined && chrome.tabs.sendMessage(tab.id, off).catch(() => undefined)));
  await chrome.permissions.remove(ALL_PAGES);
}

async function run(action: Action, tabId: number, frameId: number, selectionText: string): Promise<void> {
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ["dist/content.js"] });
    const start: StartMessage = { type: "wa:start", action, selectionText };
    await chrome.tabs.sendMessage(tabId, start, { frameId });
    await chrome.action.setBadgeText({ tabId, text: "" });
    await chrome.action.setTitle({ tabId, title: chrome.runtime.getManifest().action?.default_title ?? "" });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#b42318" });
    await chrome.action.setBadgeText({ tabId, text: "!" });
    await chrome.action.setTitle({
      tabId,
      title: say(`Writing Assistant nie ma dostępu do tej strony lub ramki, więc tekst nie został wysłany.\n${reason}`, `Writing Assistant has no access to this page or frame, so the text was not sent.\n${reason}`),
    });
  }
}

/** One for each frame, because a frame has one bubble. */
const working = new Map<string, AbortController>();

chrome.runtime.onMessage.addListener((message: RunMessage | RequestMessage | CancelMessage, sender, sendResponse) => {
  const frame = `${sender.tab?.id} ${sender.frameId}`;
  if (message?.type === "wa:cancel") return void working.get(frame)?.abort();
  if (message?.type === "wa:run") {
    if (sender.tab?.id !== undefined) void run(message.action, sender.tab.id, sender.frameId ?? 0, message.selectionText);
    return;
  }
  if (message?.type !== "wa:request") return;
  working.get(frame)?.abort();
  const stop = new AbortController();
  working.set(frame, stop);
  void requestResult(message, stop.signal).then((reply) => {
    if (working.get(frame) === stop) working.delete(frame);
    sendResponse(reply);
  });
  return true;
});

async function requestResult({ action, request }: RequestMessage, stopped: AbortSignal): Promise<RequestReply> {
  const retry = RETRY[action];
  const run = crypto.randomUUID();
  const signal = AbortSignal.any([stopped, AbortSignal.timeout(FETCH_TIMEOUT_MS)]);
  const stop = () => void fetch(`${SERVER_URL}/api/stop`, { method: "POST", credentials: "include", headers: { [RUN_HEADER]: run } }).catch(() => undefined);
  signal.addEventListener("abort", stop);
  try {
    const response = await fetch(`${SERVER_URL}/api/${action}`, {
      method: "POST",
      // The session of the whole system. Chrome sends it because the manifest names this host.
      credentials: "include",
      headers: { "Content-Type": "application/json", "Accept-Language": LANGUAGE, [RUN_HEADER]: run },
      body: JSON.stringify(request),
      signal,
    });
    const body = (await response.json().catch(() => undefined)) as
      | TranslateResult
      | CorrectResult
      | ErrorBody
      | undefined;
    if (!response.ok || !body || "error" in body) {
      if (body && "error" in body && body.login) return { ok: false, error: say("Zaloguj się, a potem spróbuj ponownie.", "Sign in, then try again."), login: body.login };
      const detail = body && "error" in body ? body.error : `HTTP ${response.status}`;
      return { ok: false, error: `${retry} (${detail})` };
    }
    return { ok: true, action, result: body } as RequestReply;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError") {
      return { ok: false, error: say(`${retry} (serwer nie odpowiedział w ${FETCH_TIMEOUT_MS / 1000} s)`, `${retry} (the server did not answer within ${FETCH_TIMEOUT_MS / 1000} s)`) };
    }
    return { ok: false, error: say(`${retry} (brak połączenia z ${SERVER_URL}; uruchom serwer: bun run dev)`, `${retry} (no connection to ${SERVER_URL}; start the server: bun run dev)`) };
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
