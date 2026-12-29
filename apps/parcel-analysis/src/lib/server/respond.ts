import { AccessRefused, type Identity, type Needed } from "auth-client";
import { isDatabaseFailure } from "database";
import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { z } from "zod";
import { LayoutRefused } from "../agent/layout";
import { ModelFailure, ModelUnavailable } from "../agent/model";
import { ParcelNotFound } from "../sources/uldk";
import { auth } from "./access";
import { asPerson } from "./owner";
import { store } from "./store";

/** A JSON content type forces a preflight, so another website cannot post to the local app. */
export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest(say("Oczekiwano application/json.", "Expected application/json."));
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new BadRequest(parsed.error.issues[0]?.message ?? say("Nieprawidłowe dane.", "Invalid data."));
  return parsed.data;
}

export class BadRequest extends Error {}

type Work = (who: Identity) => Promise<Response | object>;
export const respond = (request: Pick<Request, "headers">, needed: Needed, work: Work): Promise<Response> =>
  inLanguage(languageOf(request.headers), () => answer(request, needed, work));

async function answer(request: Pick<Request, "headers">, needed: Needed, work: Work): Promise<Response> {
  try {
    const who = await auth().require(request.headers, needed);
    await store().adopt(who);
    const result = await asPerson(who.id, () => work(who));
    return result instanceof Response ? result : Response.json(result);
  } catch (error) {
    if (error instanceof AccessRefused) return Response.json({ error: error.message }, { status: error.status });
    const { status, shown } = explain(error);
    return Response.json({ error: shown }, { status });
  }
}

/** For a stream, which has already answered with 200 when an error comes. */
export const shownError = (error: unknown): string => explain(error).shown;

function explain(error: unknown): { status: number; shown: string } {
  const message = error instanceof Error ? error.message : String(error);
  const status =
    error instanceof BadRequest ? 400
      : error instanceof ParcelNotFound ? 404
        : error instanceof LayoutRefused ? 409
          : error instanceof ModelUnavailable ? 503
            : 502;
  if (status === 502) console.error(error);
  if (isDatabaseFailure(error)) return { status: 503, shown: say("Nie udało się zapisać ani odczytać danych. Spróbuj ponownie za chwilę.", "The data could not be saved or read. Try again in a moment.") };
  const shown = status === 404 ? say(`Nie znaleziono działki. ${message}`, `The plot was not found. ${message}`) : status === 502 && !(error instanceof ModelFailure) ? say(`Usługa zewnętrzna zawiodła: ${message.slice(0, 200)}`, `An outside service failed: ${message.slice(0, 200)}`) : message;
  return { status, shown };
}

export const parcelParam = (request: Request) => new URL(request.url).searchParams.get("id") ?? "";
export const variantParam = (request: Request) => Number(new URL(request.url).searchParams.get("variant") ?? 0);
