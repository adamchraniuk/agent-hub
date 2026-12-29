import { AsyncLocalStorage } from "node:async_hooks";
import { say } from "language";
import type { ModelCall } from "../agent/model";
import { owner } from "./owner";

export class Busy extends Error {}

/** "large" calls lay out a plot or read a plan and can take minutes. "small" ones read a message and take seconds, so they do not stand in one queue. */
export type Size = "large" | "small";
interface Limits {
  /** Tasks of one person at once. The default has room for both tasks that the hub does at once for a person, and for some in the editor. */
  tasks: number;
  /** People with tasks at once. It bounds the queue: whoever has started is never refused halfway. */
  people: number;
  callsOfOne: number;
  calls: Record<Size, number>;
}

function setting(name: string, usual: number): number {
  const value = process.env[name]?.trim();
  if (!value) return usual;
  if (/^[1-9]\d{0,5}$/.test(value)) return Number(value);
  console.warn(`${name} must be a whole number from 1. Using ${usual}.`);
  return usual;
}
const limitsNow = (): Limits => ({
  tasks: setting("MAX_PER_PERSON", 6), people: setting("MAX_PEOPLE", 20), callsOfOne: setting("MAX_CALLS_PER_PERSON", 4),
  calls: { large: setting("MAX_MODEL_CALLS", 8), small: setting("MAX_SMALL_CALLS", 4) },
});

interface Pool { calls: Map<string, number>; waiting: Waiting[] }
interface Waiting { person: string; go: () => void }
interface Gate { limits: Limits; tasks: Map<string, number>; exports: Map<string, number>; pools: Record<Size, Pool>; running: Map<string, Promise<unknown>> }
const pool = (): Pool => ({ calls: new Map(), waiting: [] });
const holder = globalThis as { parcelGate?: Gate };
const gate = (): Gate => (holder.parcelGate ??= { limits: limitsNow(), tasks: new Map(), exports: new Map(), pools: { large: pool(), small: pool() }, running: new Map() });

const count = (of: Map<string, number>, person: string) => of.get(person) ?? 0;
function add(to: Map<string, number>, person: string, by: 1 | -1) {
  const next = count(to, person) + by;
  if (next) to.set(person, next);
  else to.delete(person);
}

interface Task { running: number; waiting: number; told: boolean; tell?: (waits: boolean) => void }
const inTask = new AsyncLocalStorage<Task>();

function changed(task: Task | undefined, running: number, waiting: number) {
  if (!task) return;
  task.running += running;
  task.waiting += waiting;
  const waits = task.waiting > 0 && task.running === 0;
  if (waits === task.told) return;
  task.told = waits;
  task.tell?.(waits);
}

/** Work that asks the model. A task inside a task counts once, so one answer in the chat is one task. `tell` hears when all of it waits for a free model, and when it goes on. */
export async function asTask<T>(work: () => Promise<T>, tell?: (waits: boolean) => void): Promise<T> {
  if (inTask.getStore()) return work();
  const person = owner();
  const { tasks, limits } = gate();
  if (count(tasks, person) >= limits.tasks) throw new Busy(say("Agent pracuje już nad kilkoma Twoimi zadaniami. Poczekaj, aż któreś się skończy, i spróbuj ponownie.", "The agent is already working on several of your tasks. Wait until one of them ends and try again."));
  if (!tasks.has(person) && tasks.size >= limits.people) throw new Busy(say("Z agenta korzysta teraz zbyt wiele osób. Spróbuj ponownie za kilka minut.", "Too many people are using the agent now. Try again in a few minutes."));
  add(tasks, person, 1);
  try {
    return await inTask.run({ running: 0, waiting: 0, told: false, tell }, work);
  } finally {
    add(tasks, person, -1);
  }
}

const [EXPORTS_OF_ONE, EXPORTS_OF_ALL] = [3, 10];
/** Files to download ask no model, so they take no place of the people who work with the agent. */
export async function asExport<T>(work: () => Promise<T>): Promise<T> {
  const person = owner();
  const { exports } = gate();
  if (count(exports, person) >= EXPORTS_OF_ONE || [...exports.values()].reduce((a, b) => a + b, 0) >= EXPORTS_OF_ALL) throw new Busy(say("Robi się już kilka plików. Spróbuj ponownie za chwilę.", "Several files are being made already. Try again in a moment."));
  add(exports, person, 1);
  try {
    return await work();
  } finally {
    add(exports, person, -1);
  }
}

function hasRoom(size: Size, person: string): boolean {
  const { limits, pools } = gate();
  const { calls } = pools[size];
  const all = limits.calls[size];
  // One person never has every place, so that another one's short question does not wait for theirs.
  return count(calls, person) < Math.min(limits.callsOfOne, Math.max(1, all - 1)) && [...calls.values()].reduce((a, b) => a + b, 0) < all;
}

async function enter(size: Size, person: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const { calls, waiting } = gate().pools[size];
  if (hasRoom(size, person)) return add(calls, person, 1);
  const task = inTask.getStore();
  changed(task, 0, 1);
  try {
    await new Promise<void>((done, refuse) => {
      const leave = () => {
        waiting.splice(waiting.indexOf(mine), 1);
        refuse(signal!.reason);
      };
      const mine: Waiting = { person, go: () => { signal?.removeEventListener("abort", leave); done(); } };
      waiting.push(mine);
      signal?.addEventListener("abort", leave, { once: true });
    });
  } finally {
    changed(task, 0, -1);
  }
}

function leave(size: Size, person: string) {
  const { calls, waiting } = gate().pools[size];
  add(calls, person, -1);
  const next = () => waiting.findIndex((w) => hasRoom(size, w.person));
  for (let at = next(); at >= 0; at = next()) {
    const [{ person: other, go }] = waiting.splice(at, 1) as [Waiting];
    add(calls, other, 1);
    go();
  }
}

export async function turn<T>(size: Size, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  const person = owner();
  const task = inTask.getStore();
  await enter(size, person, signal);
  changed(task, 1, 0);
  try {
    signal?.throwIfAborted();
    return await work();
  } finally {
    changed(task, -1, 0);
    leave(size, person);
  }
}

export const inTurn = (call: ModelCall, size: Size = "large"): ModelCall => (request) => turn(size, request.signal, () => call(request));

/** The same work asked for again while it runs is done once, for everybody. */
export function shared<T>(name: string, work: () => Promise<T>): Promise<T> {
  const { running } = gate();
  const before = running.get(name) as Promise<T> | undefined;
  if (before) return before;
  const now = work().finally(() => running.delete(name));
  running.set(name, now);
  return now;
}
