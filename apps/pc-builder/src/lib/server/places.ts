import { say } from "language";
import type { ModelCall } from "../agent/model";
import { Busy } from "./respond";

const MAX_CALLS = 2;
const MAX_PEOPLE = 10;

interface Places {
  calls: number;
  waiting: Set<() => void>;
  people: Set<string>;
}
const shared = globalThis as typeof globalThis & { pcPlaces?: Places };
const places = (shared.pcPlaces ??= { calls: 0, waiting: new Set(), people: new Set() });

async function enter(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (places.calls < MAX_CALLS) {
    places.calls++;
    return;
  }
  await new Promise<void>((go, giveUp) => {
    const start = () => {
      signal?.removeEventListener("abort", leave);
      go();
    };
    const leave = () => {
      places.waiting.delete(start);
      giveUp(signal!.reason);
    };
    places.waiting.add(start);
    signal?.addEventListener("abort", leave, { once: true });
  });
}

function free(): void {
  const [next] = places.waiting;
  if (!next) {
    places.calls--;
    return;
  }
  places.waiting.delete(next);
  next();
}

/** Every call uses the owner's limit or money, so at most two run at a time and the rest wait. */
export const gated = (call: ModelCall): ModelCall => async (input) => {
  await enter(input.signal);
  try {
    input.signal?.throwIfAborted();
    return await call(input);
  } finally {
    free();
  }
};

/** The limit counts people and not model calls, so work that has started is never refused half-way. */
export async function forPerson<T>(id: string, work: () => Promise<T>): Promise<T> {
  if (places.people.has(id)) throw new Busy(say("Agent już pracuje. Poczekaj, aż skończy.", "The agent is already working. Wait until it is done."));
  if (places.people.size >= MAX_PEOPLE) throw new Busy(say("Z agenta korzysta teraz wiele osób i kolejka jest pełna. Spróbuj ponownie za kilka minut.", "Many people are using the agent now and the queue is full. Try again in a few minutes."));
  places.people.add(id);
  try {
    return await work();
  } finally {
    places.people.delete(id);
  }
}
