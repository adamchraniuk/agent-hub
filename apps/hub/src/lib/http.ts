import { say } from "language";
import { z } from "zod";

/** The message is safe to show: it was written in this app or by an agent for its own user. */
export class AgentProblem extends Error {}
/** The agent refused the confirmation before it did anything with it. */
export class NothingSent extends AgentProblem {}

const problem = z.object({ error: z.string() });

export async function problemFrom(response: Response, agent: string): Promise<AgentProblem> {
  const body = problem.safeParse(await response.json().catch(() => null));
  return new AgentProblem(body.success ? body.data.error : say(`Agent „${agent}” odpowiedział błędem ${response.status}.`, `The agent “${agent}” answered with error ${response.status}.`));
}

export async function reach(url: string, agent: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new AgentProblem(say(`Agent „${agent}” nie odpowiada. Uruchom go i spróbuj ponownie.`, `The agent “${agent}” does not answer. Start it and try again.`), { cause });
  }
}

export async function askAgent<T>(url: string, agent: string, schema: z.ZodType<T>, init: { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> {
  const response = await reach(url, agent, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { ...init.headers, ...(init.body !== undefined && { "Content-Type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  return answerOf(response, agent, schema);
}

export async function answerOf<T>(response: Response, agent: string, schema: z.ZodType<T>): Promise<T> {
  if (!response.ok) throw await problemFrom(response, agent);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new AgentProblem(say(`Agent „${agent}” odpowiedział w nieznanym formacie. Mógł się zmienić od czasu, gdy powstał hub.`, `The agent “${agent}” answered in an unknown format. It may have changed since the hub was made.`));
  return parsed.data;
}
