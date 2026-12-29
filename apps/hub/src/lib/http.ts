import { z } from "zod";

/** The message is safe to show: it was written in this app or by an agent for its own user. */
export class AgentProblem extends Error {}

const problem = z.object({ error: z.string() });

export async function problemFrom(response: Response, agent: string): Promise<AgentProblem> {
  const body = problem.safeParse(await response.json().catch(() => null));
  return new AgentProblem(body.success ? body.data.error : `Agent „${agent}” odpowiedział błędem ${response.status}.`);
}

export async function reach(url: string, agent: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new AgentProblem(`Agent „${agent}” nie odpowiada. Uruchom go i spróbuj ponownie.`, { cause });
  }
}

export async function askAgent<T>(url: string, agent: string, schema: z.ZodType<T>, init: { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> {
  const response = await reach(url, agent, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: { ...init.headers, ...(init.body !== undefined && { "Content-Type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!response.ok) throw await problemFrom(response, agent);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new AgentProblem(`Agent „${agent}” odpowiedział w nieznanym formacie. Mógł się zmienić od czasu, gdy powstał hub.`);
  return parsed.data;
}
