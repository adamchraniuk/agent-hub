import { createPlaces, limitsFrom, PlaceRefused, type Places } from "agent-models/places";
import { AccessRefused, type Auth, type Identity, type Needed } from "auth-client";
import { inSpoken, LANGUAGE_COOKIE, languageOf, say } from "language";
import { inLanguage } from "language/server";
import { asUsage, fromRequest } from "model-usage";
import { z } from "zod";
import { MAX_SEGMENTS, MAX_TEXT_LENGTH, RUN_HEADER, type CorrectResult, type ErrorBody, type HealthBody, type TranslateResult } from "../../shared/types.ts";
import { hostOf } from "../../shared/page.ts";
import { BodyTooLong, readJson } from "./body.ts";
import { chatResponse, fromLocalProgram, refusedPlace } from "./chat.ts";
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
  /** Only this extension is answered. Without it none is, because any other one could use the session of the person. */
  extensionId?: string;
  timeoutMs?: number;
  places?: Places;
  /** How long a request of the extension waits for its turn. */
  waitMs?: number;
  log?: (line: string) => void;
};

/** The extension gives up after 25 s and the model may take 15 s, so a longer wait would end without a reason. */
const WAIT_MS = 9_000;
/** A person can start the next field before the last one is done, so one piece of work at a time would be too few. */
const LIMITS = { calls: 4, people: 20, perPerson: 3 };

/** Every character of the text can take six bytes in JSON, and the text comes twice, whole and in segments. */
const MAX_BODY = 100_000;

const requestBody = z
  .object({
  text: z
    .string()
    .max(MAX_TEXT_LENGTH)
    .refine((text) => text.trim().length > 0, "text is empty"),
  segments: z.array(z.string()).min(1).max(MAX_SEGMENTS).optional(),
  target: z.enum(["pl", "en"]).optional(),
  pageHost: z.string().max(2000).optional(),
  /** The whole address, from an extension older than 0.3.0. */
  pageUrl: z.string().max(2000).optional(),
})
  .refine(({ text, segments }) => !segments || gapsBetween(text, segments) !== undefined, "segments do not match text")
  .transform(({ pageHost, pageUrl, ...request }) => ({ ...request, pageHost: hostOf(pageHost ?? pageUrl ?? "") }));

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
  return !!extensionId && origin === `chrome-extension://${extensionId}`;
}

/** The bubble of the extension is in the browser's language, because we agreed to ask for no permission to read the choice. The answer has to match. */
function withoutChoice(source: Headers): Headers {
  const headers = new Headers(source);
  const cookies = headers.get("cookie")?.split(";").filter((cookie) => !cookie.trim().startsWith(`${LANGUAGE_COOKIE}=`));
  if (cookies) headers.set("cookie", cookies.join(";"));
  return headers;
}

function isTimeout(cause: unknown): boolean {
  return cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
}

export function createApp(deps: AppDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? console.log;
  const places = deps.places ?? createPlaces("writing-assistant", limitsFrom(process.env, LIMITS));

  /** Chrome keeps the connection of a request that the extension has given up, so the extension has to say that it left. */
  const working = new Map<string, AbortController>();
  const runOf = (who: Identity, source: Headers) => `${who.id} ${source.get(RUN_HEADER)}`;

  async function admit(source: Headers, needed: Needed): Promise<Identity | Response> {
    const headers = new Headers(source);
    // The login refuses a session sent from another address. The extension is one, and only it is let through here.
    if (originAllowed(headers.get("origin"), deps.extensionId)) headers.delete("origin");
    try {
      return await deps.auth.require(headers, needed);
    } catch (cause) {
      if (!(cause instanceof AccessRefused)) throw cause;
      const login = cause.status === 503 ? {} : { login: `${deps.auth.origin}/login` };
      return Response.json({ error: cause.message, ...login } satisfies ErrorBody, { status: cause.status });
    }
  }

  async function answer(request: Request, pathname: string, headers: Headers): Promise<Response> {
    if (pathname === "/api/health" && request.method === "GET") {
      const body: HealthBody = deps.model.ok
        ? { ok: true, model: deps.model.spec, rulesVersion: deps.rules.version }
        : { ok: false, model: null, reason: inSpoken(deps.model.reason), rulesVersion: deps.rules.version };
      return Response.json(body);
    }

    if (pathname === "/api/agent" && request.method === "GET") {
      const who = await admit(headers, "agent");
      if (who instanceof Response) return who;
      const { model } = deps;
      return Response.json({ protocol: 1, id: "writing", name: say("Tłumaczenie i korekta", "Translation and correction"), model: { ready: model.ok, name: model.ok ? model.spec : "", message: model.ok ? "" : inSpoken(model.reason) }, skills: true, graph: GRAPH, example: null });
    }
    if (pathname === "/api/agent/chat" && request.method === "POST") {
      if (!fromLocalProgram(request.headers)) return error(say("Przyjmuję zapytania tylko od programów na tym komputerze.", "Requests are accepted only from programs on this computer."), 403);
      const who = await admit(headers, "agent");
      if (who instanceof Response) return who;
      if (!deps.model.ok) return error(inSpoken(deps.model.reason), 503);
      const { model } = deps.model;
      return (await asUsage(fromRequest(who, request.headers), () => chatResponse(request, model, deps.rules, (work) => places.forPerson(who.id, () => places.run(work, { signal: request.signal })), deps.timeoutMs))) ?? error(say("Nieprawidłowe dane.", "Invalid data."), 400);
    }

    if (pathname === "/api/stop" && request.method === "POST" && originAllowed(request.headers.get("origin"), deps.extensionId)) {
      const who = await admit(headers, "user");
      if (who instanceof Response) return who;
      working.get(runOf(who, request.headers))?.abort();
      return new Response(null, { status: 204 });
    }

    const action = ACTIONS[pathname];
    if (action && request.method === "POST") {
      if (!originAllowed(request.headers.get("origin"), deps.extensionId)) {
        if (!deps.extensionId && request.headers.get("origin")?.startsWith("chrome-extension://")) {
          return error(say("Serwer nie zna jeszcze tej wtyczki. Skopiuj jej identyfikator z chrome://extensions, wpisz go jako EXTENSION_ID w pliku .env i uruchom serwer ponownie.", "The server does not know this extension yet. Copy its id from chrome://extensions, set it as EXTENSION_ID in the .env file and restart the server."), 403);
        }
        return error(say("Przyjmuję zapytania tylko od wtyczki Writing Assistant.", "Requests are accepted only from the Writing Assistant extension."), 403);
      }
      const who = await admit(headers, "user");
      if (who instanceof Response) return who;
      if (!deps.model.ok) return error(inSpoken(deps.model.reason), 503);

      const parsed = requestBody.safeParse(await readJson(request, MAX_BODY));
      if (!parsed.success) {
        return error(say(`Nieprawidłowe dane: tekst musi mieć 1–${MAX_TEXT_LENGTH} znaków i zgadzać się ze swoimi fragmentami.`, `Invalid request: the text must have 1–${MAX_TEXT_LENGTH} characters and match its segments.`), 400);
      }

      const started = performance.now();
      const elapsed = () => `${Math.round(performance.now() - started)}ms`;
      let result: TranslateResult | CorrectResult;
      const run = runOf(who, request.headers);
      const stop = new AbortController();
      if (request.headers.has(RUN_HEADER)) working.set(run, stop);
      const signal = AbortSignal.any([request.signal, stop.signal]);
      try {
        const { model } = deps.model;
        const work = () => action.run({ model, rules: deps.rules, request: parsed.data, timeoutMs: deps.timeoutMs, signal });
        result = await asUsage({ person: who.id, source: "extension" }, () => places.forPerson(who.id, () => places.run(work, { signal, waitMs: deps.waitMs ?? WAIT_MS })));
      } catch (cause) {
        // Error names only: provider errors carry the request, and with it the page text.
        log(`${action.name} failed ${cause instanceof Error ? cause.name : "unknown"} ${elapsed()}`);
        if (cause instanceof PlaceRefused) return error(refusedPlace(cause), 429);
        if (isTimeout(cause)) return error(say("Model nie odpowiedział na czas.", "The model did not answer in time."), 504);
        if (cause instanceof EmptyTranslationError) return error(say("Model zwrócił puste tłumaczenie.", "The model returned an empty translation."), 502);
        if (cause instanceof SegmentMismatchError) return error(say("Model nie zachował formatowania.", "The model did not keep the formatting."), 502);
        return error(say("Model nie odpowiedział.", "The model did not answer."), 502);
      } finally {
        if (working.get(run) === stop) working.delete(run);
      }

      log(`${action.name} ${summary(result)} chars=${parsed.data.text.length} ${elapsed()} rules=${deps.rules.version}`);
      return Response.json(result);
    }

    return error(say("Nie znaleziono.", "Not found."), 404);
  }

  async function answerOrRefuse(request: Request, pathname: string, headers: Headers): Promise<Response> {
    try {
      return await answer(request, pathname, headers);
    } catch (cause) {
      if (cause instanceof BodyTooLong) return error(say("Zapytanie jest za długie.", "The request is too long."), 413);
      throw cause;
    }
  }

  return (request) => {
    const { pathname } = new URL(request.url);
    const headers = ACTIONS[pathname] ? withoutChoice(request.headers) : request.headers;
    return inLanguage(languageOf(headers), () => answerOrRefuse(request, pathname, headers));
  };
}
