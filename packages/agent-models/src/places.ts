import { AsyncLocalStorage } from "node:async_hooks";
import { type LanguageModel, wrapLanguageModel } from "ai";

export interface Limits {
  /** Model calls at once in the whole app. More of them wait. */
  calls: number;
  /** People with work at once, running or waiting. More of them are refused. */
  people: number;
  /** Pieces of work of one person at once. */
  perPerson: number;
}

/** "person": this one has enough work already. "full": too many people, or a wait that took too long. */
export class PlaceRefused extends Error {
  override name = "PlaceRefused";
  constructor(readonly reason: "person" | "full") {
    super(reason === "person" ? "This person has work in progress" : "The queue is full");
  }
}

const SETTINGS: Record<keyof Limits, string> = { calls: "MAX_MODEL_CALLS", people: "MAX_PEOPLE", perPerson: "MAX_PER_PERSON" };

export function limitsFrom(env: Record<string, string | undefined>, defaults: Limits): Limits {
  const limit = (key: keyof Limits) => {
    const value = env[SETTINGS[key]]?.trim();
    if (!value) return defaults[key];
    if (/^[1-9]\d{0,5}$/.test(value)) return Number(value);
    console.warn(`${SETTINGS[key]} must be a whole number from 1. Using ${defaults[key]}.`);
    return defaults[key];
  };
  return { calls: limit("calls"), people: limit("people"), perPerson: limit("perPerson") };
}

interface State {
  calls: number;
  waiting: Set<() => void>;
  people: Map<string, number>;
  inside: AsyncLocalStorage<true>;
}

export interface WaitOptions {
  signal?: AbortSignal;
  /** Refuses after this time without a place. The work itself may take longer. */
  waitMs?: number;
}

export type Places = ReturnType<typeof createPlaces>;

/**
 * Limits the model work of one app. The state belongs to the process and the name, because Next.js copies this
 * module into several bundles and a dev server loads it again after a change.
 */
export function createPlaces(name: string, limits: Limits) {
  const holder = globalThis as unknown as Record<symbol, State | undefined>;
  const state = (holder[Symbol.for(`agent-models.places.${name}`)] ??= { calls: 0, waiting: new Set(), people: new Map(), inside: new AsyncLocalStorage() });

  async function take({ signal, waitMs }: WaitOptions): Promise<void> {
    signal?.throwIfAborted();
    if (state.calls < limits.calls) {
      state.calls++;
      return;
    }
    await new Promise<void>((go, refuse) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settle = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", left);
        state.waiting.delete(start);
      };
      const start = () => {
        settle();
        go();
      };
      const left = () => {
        settle();
        refuse(signal!.reason);
      };
      state.waiting.add(start);
      signal?.addEventListener("abort", left, { once: true });
      if (waitMs !== undefined) timer = setTimeout(() => {
        settle();
        refuse(new PlaceRefused("full"));
      }, waitMs);
    });
  }

  function free(): void {
    const [next] = state.waiting;
    if (next) next();
    else state.calls--;
  }

  /** Does the work when there is a place for a model call. Work inside it takes no second place. */
  async function run<T>(work: () => PromiseLike<T>, options: WaitOptions = {}): Promise<T> {
    if (state.inside.getStore()) return work();
    await take(options);
    try {
      options.signal?.throwIfAborted();
      return await state.inside.run(true, work);
    } finally {
      free();
    }
  }

  /** The same function, but each call waits for a place. */
  const gated = <A extends { signal?: AbortSignal }, R>(call: (request: A) => PromiseLike<R>) => (request: A): Promise<R> => run(() => call(request), { signal: request.signal });

  /** The same model, but each call waits for a place, so an agent holds none while its tools run or a person decides. */
  function model(original: LanguageModel): LanguageModel {
    if (typeof original === "string") throw new Error("A model given by name cannot be limited");
    return wrapLanguageModel({
      model: original as Parameters<typeof wrapLanguageModel>[0]["model"],
      middleware: {
        specificationVersion: "v4",
        wrapGenerate: ({ doGenerate, params }) => run(doGenerate, { signal: params.abortSignal }),
        wrapStream: async ({ doStream, params: { abortSignal: signal } }) => {
          if (state.inside.getStore()) return doStream();
          await take({ signal });
          let held = true;
          const leave = () => {
            if (!held) return;
            held = false;
            signal?.removeEventListener("abort", leave);
            free();
          };
          signal?.addEventListener("abort", leave, { once: true });
          try {
            signal?.throwIfAborted();
            const { stream, ...rest } = await doStream();
            const reader = stream.getReader();
            type Part = typeof stream extends ReadableStream<infer P> ? P : never;
            return {
              ...rest,
              stream: new ReadableStream<Part>({
                async pull(out) {
                  try {
                    const { done, value } = await reader.read();
                    if (done || value.type === "finish") leave();
                    if (done) out.close();
                    else out.enqueue(value);
                  } catch (error) {
                    leave();
                    out.error(error);
                  }
                },
                cancel(reason) {
                  leave();
                  return reader.cancel(reason);
                },
              }),
            };
          } catch (error) {
            leave();
            throw error;
          }
        },
      },
    });
  }

  /** Counts a person in and gives back what counts them out. Work that has started is never refused, because the limit is on people. */
  function enter(id: string): () => void {
    const now = state.people.get(id) ?? 0;
    if (now >= limits.perPerson) throw new PlaceRefused("person");
    if (!now && state.people.size >= limits.people) throw new PlaceRefused("full");
    state.people.set(id, now + 1);
    let here = true;
    return () => {
      if (!here) return;
      here = false;
      const left = state.people.get(id)! - 1;
      if (left) state.people.set(id, left);
      else state.people.delete(id);
    };
  }

  async function forPerson<T>(id: string, work: () => Promise<T>): Promise<T> {
    const leave = enter(id);
    try {
      return await work();
    } finally {
      leave();
    }
  }

  return { run, gated, model, enter, forPerson };
}
