import { AccessRefused, type Identity, type Needed } from "auth-client";
import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { asUsage, fromRequest } from "model-usage";
import { z } from "zod";
import { NothingFits } from "../agent/build";
import { ModelFailure, ModelUnavailable, ProviderFailure } from "../agent/model";
import { auth } from "./access";

const MAX_BODY = 20_000;

export class BadRequest extends Error {}
export class Busy extends Error {}
export class Conflict extends Error {}

async function limitedText(request: Request, max: number): Promise<string> {
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > max) {
      await reader!.cancel();
      throw new BadRequest(say("Zapytanie jest za długie.", "The request is too long."));
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return text + decoder.decode();
}

/** A JSON content type forces a preflight, so another website cannot post to the local app. */
export async function readBody<T>(request: Request, schema: z.ZodType<T>, max = MAX_BODY): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest(say("Oczekiwano application/json.", "Expected application/json."));
  const text = await limitedText(request, max);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new BadRequest(say("Nieprawidłowe dane.", "Invalid data."));
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequest(say("Nieprawidłowe dane.", "Invalid data."));
  return parsed.data;
}

/** For a stream, which has already answered with 200 when an error comes. */
export function shownError(error: unknown): string {
  if (KNOWN.some(([type]) => error instanceof type)) return (error as Error).message;
  console.error("Unexpected error:", error instanceof Error ? error.name : typeof error);
  return say("Coś poszło nie tak. Spróbuj ponownie.", "Something went wrong. Try again.");
}

const KNOWN: [new (...args: never[]) => Error, number][] = [[BadRequest, 400], [NothingFits, 409], [Conflict, 409], [Busy, 429], [ModelUnavailable, 503], [ModelFailure, 502], [ProviderFailure, 502]];

/** Answers in the language that the person chose. Only messages written in this app reach the browser. The log gets the kind of error, never what the user wrote. */
export const respond = (request: Pick<Request, "headers">, needed: Needed, work: (who: Identity) => Promise<object>): Promise<Response> => inLanguage(languageOf(request.headers), async () => {
  try {
    const who = await auth().require(request.headers, needed);
    return Response.json(await asUsage(fromRequest(who, request.headers), () => work(who)), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AccessRefused) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    const known = KNOWN.find(([type]) => error instanceof type);
    if (!known) console.error("Unexpected error:", error instanceof Error ? error.name : typeof error);
    return Response.json({ error: known ? (error as Error).message : say("Coś poszło nie tak. Spróbuj ponownie.", "Something went wrong. Try again.") }, { status: known?.[1] ?? 500, headers: { "Cache-Control": "no-store" } });
  }
});
