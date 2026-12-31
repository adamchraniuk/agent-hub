import { AccessRefused, type Identity, type Needed } from "auth-client";
import { isDatabaseFailure } from "database";
import { languageOf, say } from "language";
import { inLanguage } from "language/server";
import { asUsage, fromRequest } from "model-usage";
import { z } from "zod";
import { LayoutRefused } from "../agent/layout";
import { ModelFailure, ModelUnavailable } from "../agent/model";
import { SiteRefused } from "../site";
import { LineFull } from "../sources/line";
import { ParcelNotFound } from "../sources/uldk";
import { auth } from "./access";
import { FileRefused } from "./messageFiles";
import { Busy } from "./gate";
import { asPerson } from "./owner";
import { SpeciesRefused } from "./manageSpecies";
import { ProjectChanged } from "./service";
import { store, TooManyProjects } from "./store";

const MAX_BODY = 20_000;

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

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A JSON content type forces a preflight, so another website cannot post to the local app. */
export async function readBody<T>(request: Request, schema: z.ZodType<T>, max = MAX_BODY): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new BadRequest(say("Oczekiwano application/json.", "Expected application/json."));
  const body = schema.safeParse(parsed(await limitedText(request, max)));
  if (!body.success) throw new BadRequest(body.error.issues[0]?.message ?? say("Nieprawidłowe dane.", "Invalid data."));
  return body.data;
}

export class BadRequest extends Error {}

type Work = (who: Identity) => Promise<Response | object>;
export const respond = (request: Pick<Request, "headers">, needed: Needed, work: Work): Promise<Response> =>
  inLanguage(languageOf(request.headers), () => answer(request, needed, work));

async function answer(request: Pick<Request, "headers">, needed: Needed, work: Work): Promise<Response> {
  try {
    const who = await auth().require(request.headers, needed);
    await store().adopt(who);
    const result = await asUsage(fromRequest(who, request.headers), () => asPerson(who.id, () => work(who)));
    return result instanceof Response ? result : Response.json(result);
  } catch (error) {
    if (error instanceof AccessRefused) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SpeciesRefused) return Response.json({ error: error.message, fields: error.fields }, { status: error.status });
    const { status, shown } = explain(error);
    return Response.json({ error: shown, ...(error instanceof SiteRefused && error.between && { between: error.between }) }, { status });
  }
}

/** For a stream, which has already answered with 200 when an error comes. */
export const shownError = (error: unknown): string => explain(error).shown;

function explain(error: unknown): { status: number; shown: string } {
  const message = error instanceof Error ? error.message : String(error);
  const status =
    error instanceof BadRequest ? 400
      : error instanceof FileRefused ? 415
      : error instanceof ParcelNotFound ? 404
        : error instanceof ProjectChanged ? 412
        : error instanceof LayoutRefused || error instanceof SiteRefused || error instanceof TooManyProjects ? 409
          : error instanceof Busy || error instanceof LineFull ? 429
            : error instanceof ModelUnavailable ? 503
              : 502;
  if (status === 502) console.error(error);
  if (isDatabaseFailure(error)) return { status: 503, shown: say("Nie udało się zapisać ani odczytać danych. Spróbuj ponownie za chwilę.", "The data could not be saved or read. Try again in a moment.") };
  const shown = status === 404 ? say(`Nie znaleziono działki. ${message}`, `The plot was not found. ${message}`) : status === 502 && !(error instanceof ModelFailure) ? say(`Usługa zewnętrzna zawiodła: ${message.slice(0, 200)}`, `An outside service failed: ${message.slice(0, 200)}`) : message;
  return { status, shown };
}

export const parcelParam = (request: Request) => new URL(request.url).searchParams.get("id") ?? "";
export const variantParam = (request: Request) => Number(new URL(request.url).searchParams.get("variant") ?? 0);
