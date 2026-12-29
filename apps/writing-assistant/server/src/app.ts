import { AccessRefused, type Auth, type Needed } from "auth-client";
import { z } from "zod";
import { MAX_SEGMENTS, MAX_TEXT_LENGTH, type CorrectResult, type ErrorBody, type HealthBody, type TranslateResult } from "../../shared/types.ts";
import { chatResponse, fromLocalProgram } from "./chat.ts";
import { GRAPH } from "./graph.ts";
import { correct, SegmentMismatchError } from "./harness/correct.ts";
import { gapsBetween } from "../../shared/segments.ts";
import { EmptyTranslationError, type TranslateOptions, translate } from "./harness/translate.ts";
import type { Rules } from "./harness/prompt.ts";
import type { ResolvedModel } from "./llm.ts";

export type AppDeps = {
  auth: Pick<Auth, "require" | "origin">;
  model: ResolvedModel;
  rules: Rules;
  /** When set, only this extension is answered; otherwise any chrome-extension:// origin. */
  extensionId?: string;
  timeoutMs?: number;
  log?: (line: string) => void;
};

const requestBody = z
  .object({
  text: z
    .string()
    .max(MAX_TEXT_LENGTH)
    .refine((text) => text.trim().length > 0, "text is empty"),
  segments: z.array(z.string()).min(1).max(MAX_SEGMENTS).optional(),
  target: z.enum(["pl", "en"]).optional(),
  pageUrl: z.string().max(2000).optional(),
})
  .refine(({ text, segments }) => !segments || gapsBetween(text, segments) !== undefined, "segments do not match text");

type Action = { name: string; run: (options: TranslateOptions) => Promise<TranslateResult | CorrectResult> };

const ACTIONS: Record<string, Action | undefined> = {
  "/api/translate": { name: "translate", run: translate },
  "/api/correct": { name: "correct", run: correct },
};

function summary(result: TranslateResult | CorrectResult): string {
  if (result.status === "unsupported_language") return "unsupported_language";
  if (result.status === "corrected") return `${result.language} changes=${result.changes.length}`;
  return `${result.sourceLanguage}→${result.targetLanguage} warnings=${result.warnings.length}`;
}

function error(message: string, status: number): Response {
  return Response.json({ error: message } satisfies ErrorBody, { status });
}

function originAllowed(origin: string | null, extensionId: string | undefined): boolean {
  if (!origin) return false;
  return extensionId ? origin === `chrome-extension://${extensionId}` : origin.startsWith("chrome-extension://");
}

function isTimeout(cause: unknown): boolean {
  return cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
}

export function createApp(deps: AppDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? console.log;

  async function refusal(request: Request, needed: Needed): Promise<Response | null> {
    const headers = new Headers(request.headers);
    // The login refuses a session sent from another address. The extension is one, and only it is let through here.
    if (originAllowed(headers.get("origin"), deps.extensionId)) headers.delete("origin");
    try {
      await deps.auth.require(headers, needed);
      return null;
    } catch (cause) {
      if (!(cause instanceof AccessRefused)) throw cause;
      const login = cause.status === 503 ? {} : { login: `${deps.auth.origin}/login` };
      return Response.json({ error: cause.message, ...login } satisfies ErrorBody, { status: cause.status });
    }
  }

  return async (request) => {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/health" && request.method === "GET") {
      const body: HealthBody = deps.model.ok
        ? { ok: true, model: deps.model.spec, rulesVersion: deps.rules.version }
        : { ok: false, model: null, reason: deps.model.reason, rulesVersion: deps.rules.version };
      return Response.json(body);
    }

    if (pathname === "/api/agent" && request.method === "GET") {
      const refused = await refusal(request, "agent");
      if (refused) return refused;
      const { model } = deps;
      return Response.json({ protocol: 1, id: "writing", name: "Tłumaczenie i korekta", model: { ready: model.ok, name: model.ok ? model.spec : "", message: model.ok ? "" : model.reason }, skills: true, graph: GRAPH, example: null });
    }
    if (pathname === "/api/agent/chat" && request.method === "POST") {
      if (!fromLocalProgram(request.headers)) return error("Requests are accepted only from programs on this computer", 403);
      const refused = await refusal(request, "agent");
      if (refused) return refused;
      if (!deps.model.ok) return error(deps.model.reason, 503);
      return (await chatResponse(request, deps.model.model, deps.rules, deps.timeoutMs)) ?? error("Nieprawidłowe dane.", 400);
    }

    const action = ACTIONS[pathname];
    if (action && request.method === "POST") {
      if (!originAllowed(request.headers.get("origin"), deps.extensionId)) {
        return error("Requests are accepted only from the Writing Assistant extension", 403);
      }
      const refused = await refusal(request, "user");
      if (refused) return refused;
      if (!deps.model.ok) return error(deps.model.reason, 503);

      const parsed = requestBody.safeParse(await request.json().catch(() => undefined));
      if (!parsed.success) {
        return error(`Invalid request: text must have 1–${MAX_TEXT_LENGTH} characters and match its segments`, 400);
      }

      const started = performance.now();
      const elapsed = () => `${Math.round(performance.now() - started)}ms`;
      let result: TranslateResult | CorrectResult;
      try {
        result = await action.run({
          model: deps.model.model,
          rules: deps.rules,
          request: parsed.data,
          timeoutMs: deps.timeoutMs,
        });
      } catch (cause) {
        // Error names only: provider errors carry the request, and with it the page text.
        log(`${action.name} failed ${cause instanceof Error ? cause.name : "unknown"} ${elapsed()}`);
        if (isTimeout(cause)) return error("The model did not answer in time", 504);
        if (cause instanceof EmptyTranslationError) return error("The model returned an empty translation", 502);
        if (cause instanceof SegmentMismatchError) return error("The model did not keep the formatting", 502);
        return error("The model call failed", 502);
      }

      log(`${action.name} ${summary(result)} chars=${parsed.data.text.length} ${elapsed()} rules=${deps.rules.version}`);
      return Response.json(result);
    }

    return error("Not found", 404);
  };
}
