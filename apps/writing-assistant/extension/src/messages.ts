import type { CorrectResult, TextRequest, TranslateResult } from "../../shared/types.ts";

export type Action = "translate" | "correct";

export type StartMessage = { type: "wa:start"; action: Action; selectionText: string };
export type FloatingOffMessage = { type: "wa:floating-off" };

/** A click on the floating button; the service worker then does the same as for the context menu. */
export type RunMessage = { type: "wa:run"; action: Action; selectionText: string };
export type RequestMessage = { type: "wa:request"; action: Action; request: TextRequest };
export type RequestReply =
  | { ok: true; action: "translate"; result: TranslateResult }
  | { ok: true; action: "correct"; result: CorrectResult }
  | { ok: false; error: string; login?: string };
