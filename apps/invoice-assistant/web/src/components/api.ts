import { say } from "language";

export class Refused extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** The answer of the API, or an Error with a text for the person. */
export async function ask<Body>(path: string, init?: RequestInit): Promise<Body> {
  const response = await fetch(`/api/${path}`, init).catch((cause: unknown) => {
    if (init?.signal?.aborted) throw cause;
    throw new Error(say("Brak połączenia z aplikacją. Spróbuj za chwilę.", "The app cannot be reached. Try again in a moment."), { cause });
  });
  const body = (await response.json().catch(() => null)) as (Body & { error?: string }) | null;
  if (response.ok && body) return body;
  throw new Refused(body?.error ?? say("Serwer faktur nie odpowiada. Spróbuj za chwilę.", "The invoice server does not answer. Try again in a moment."), response.status);
}

export const send = <Body>(path: string, body: unknown): Promise<Body> => ask<Body>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
