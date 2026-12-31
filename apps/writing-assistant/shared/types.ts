/** Names one request of the extension, so that the extension can stop it. */
export const RUN_HEADER = "x-run";
export const SERVER_URL = "http://127.0.0.1:3010";
export const MAX_TEXT_LENGTH = 5000;
export const MAX_SEGMENTS = 200;

export type Language = "pl" | "en";

/**
 * `segments` are the formatted pieces of `text` in page order (plain, bold, link...). Between two of them `text`
 * has only whitespace. They come back in the same number and order, so each lands in its own element.
 */
export type TextRequest = {
  text: string;
  segments?: string[];
  /** Where the text comes from, without the rest of the address. */
  pageHost?: string;
};

export type TranslateRequest = TextRequest & {
  /** Forces the target language; without it the target is the other of pl/en. */
  target?: Language;
};

export type CheckWarning = {
  kind: "number" | "url" | "email" | "term" | "format";
  /** What the source has and the result lacks; empty for "format". */
  value: string;
};

export type TranslateResult =
  | {
      status: "translated";
      sourceLanguage: Language;
      targetLanguage: Language;
      translation: string;
      /** One per requested segment; absent when the request had none or the model changed their number. */
      segments?: string[];
      notes: string;
      warnings: CheckWarning[];
      rulesVersion: string;
    }
  | { status: "unsupported_language"; rulesVersion: string };

/** One edit at `start`–`end` of the segment with index `segment` (0 when the request had no segments). */
export type Change = {
  segment: number;
  start: number;
  end: number;
  before: string;
  after: string;
  reason: string;
  /** Protected values this edit would lose. Such an edit cannot be accepted. */
  warnings: CheckWarning[];
};

export type CorrectResult =
  | { status: "corrected"; language: Language; changes: Change[]; notes: string; rulesVersion: string }
  | { status: "unsupported_language"; rulesVersion: string };

/** `login` is the address of the login page, when signing in would help. */
export type ErrorBody = { error: string; login?: string };

export type HealthBody = {
  ok: boolean;
  model: string | null;
  reason?: string;
  rulesVersion: string;
};
