import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { z } from "zod";
import { AgentProblem } from "./http";

export class BadRequest extends Error {}
export class NotSignedIn extends Error {}
export class Forbidden extends Error {}
export class NotFound extends Error {}
export class Conflict extends Error {}
/** A part of the hub that must run is down; the message says how to start it. */
export class Unavailable extends Error {}

const MAX_BODY = 4_000_000;

/** A JSON content type forces a preflight, so another website cannot post to the local app. */
export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest(say("Oczekiwano application/json.", "Expected application/json."));
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new BadRequest(say("Zapytanie jest za duże.", "The request is too big."));
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new BadRequest(parsed.error.issues[0]?.code === "invalid_type" ? say("Nieprawidłowe dane.", "Invalid data.") : (parsed.error.issues[0]?.message ?? say("Nieprawidłowe dane.", "Invalid data.")));
  return parsed.data;
}

const STATUS: [new (...args: never[]) => Error, number][] = [[BadRequest, 400], [NotSignedIn, 401], [Forbidden, 403], [NotFound, 404], [Conflict, 409], [Unavailable, 503], [AgentProblem, 502]];
/** Answers in the language of the person who asks. */
export const respond = (request: Pick<Request, "headers">, work: () => Promise<Response | object> | Response | object): Promise<Response> => inLanguage(languageOf(request.headers), async () => {
  try {
    const result = await work();
    return result instanceof Response ? result : Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = STATUS.find(([type]) => error instanceof type)?.[1];
    if (!status) console.error("Request failed:", error);
    return Response.json({ error: status ? (error as Error).message : say("Coś poszło nie tak. Spróbuj ponownie.", "Something went wrong. Try again.") }, { status: status ?? 500 });
  }
});
