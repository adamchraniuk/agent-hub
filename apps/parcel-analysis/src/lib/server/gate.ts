import { AsyncLocalStorage } from "node:async_hooks";
import { say } from "language";
import type { ModelCall } from "../agent/model";
import { owner } from "./owner";

export class Busy extends Error {}

/** Room for both tasks that the hub does at once for a person, and for some in the editor. Above it a new task is refused. */
export const TASKS_OF_ONE = 6;
/** One layout task asks about two variants at once. Above these numbers a call waits, so a task that has started is never refused halfway. */
export const CALLS_OF_ONE = 4;
export const CALLS_OF_ALL = 8;

interface Waiting { person: string; go: () => void }
interface Gate { tasks: Map<string, number>; calls: Map<string, number>; waiting: Waiting[]; running: Map<string, Promise<unknown>> }
const holder = globalThis as { parcelGate?: Gate };
const gate = (): Gate => (holder.parcelGate ??= { tasks: new Map(), calls: new Map(), waiting: [], running: new Map() });

const count = (of: Map<string, number>, person: string) => of.get(person) ?? 0;
function add(to: Map<string, number>, person: string, by: 1 | -1) {
  const next = count(to, person) + by;
  if (next) to.set(person, next);
  else to.delete(person);
}

const inTask = new AsyncLocalStorage<true>();

/** Work that asks the model. A task inside a task counts once, so one answer in the chat is one task. */
export async function asTask<T>(work: () => Promise<T>): Promise<T> {
  if (inTask.getStore()) return work();
  const person = owner();
  const { tasks } = gate();
  if (count(tasks, person) >= TASKS_OF_ONE) throw new Busy(say("Agent pracuje już nad kilkoma Twoimi zadaniami. Poczekaj, aż któreś się skończy, i spróbuj ponownie.", "The agent is already working on several of your tasks. Wait until one of them ends and try again."));
  add(tasks, person, 1);
  try {
    return await inTask.run(true, work);
  } finally {
    add(tasks, person, -1);
  }
}

const hasRoom = (person: string) => count(gate().calls, person) < CALLS_OF_ONE && [...gate().calls.values()].reduce((a, b) => a + b, 0) < CALLS_OF_ALL;

function enter(person: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const { calls, waiting } = gate();
  if (hasRoom(person)) {
    add(calls, person, 1);
    return Promise.resolve();
  }
  return new Promise((done, refuse) => {
    const leave = () => {
      waiting.splice(waiting.indexOf(mine), 1);
      refuse(signal!.reason);
    };
    const mine: Waiting = { person, go: () => { signal?.removeEventListener("abort", leave); done(); } };
    waiting.push(mine);
    signal?.addEventListener("abort", leave, { once: true });
  });
}

function leave(person: string) {
  const { calls, waiting } = gate();
  add(calls, person, -1);
  for (let next = waiting.findIndex((w) => hasRoom(w.person)); next >= 0; next = waiting.findIndex((w) => hasRoom(w.person))) {
    const [{ person: other, go }] = waiting.splice(next, 1) as [Waiting];
    add(calls, other, 1);
    go();
  }
}

export const inTurn = (call: ModelCall): ModelCall => async (request) => {
  const person = owner();
  await enter(person, request.signal);
  try {
    return await call(request);
  } finally {
    leave(person);
  }
};

/** The same work asked for again while it runs is done once, for everybody. */
export function shared<T>(name: string, work: () => Promise<T>): Promise<T> {
  const { running } = gate();
  const before = running.get(name) as Promise<T> | undefined;
  if (before) return before;
  const now = work().finally(() => running.delete(name));
  running.set(name, now);
  return now;
}
