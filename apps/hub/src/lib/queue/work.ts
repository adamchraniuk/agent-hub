import { generateId, type UIMessageChunk } from "ai";
import { DelayedError, UnrecoverableError, Worker } from "bullmq";
import { say } from "language";
import { inLanguage } from "language/server";
import { asUsage } from "model-usage";
import { actingFor } from "../access";
import type { Matter, RunRecord } from "../contract";
import type { ModelCall } from "../model/resolve";
import { route } from "../router";
import type { HubStore } from "../store/db";
import { untilQuestion } from "../stream/thread";
import { turnStream } from "../turn";
import { ALIVE, CANCEL, connect, DESK, QUEUE } from "./redis";
import { settle } from "./settle";
import { type TaskData, Tasks } from "./tasks";
import { SHUTDOWN } from "./words";

const BEAT_MS = 3000;
const TIDY_MS = 10_000;
const DATABASE_AWAY_MS = 2000;
const cardFirst = () => say("Ten agent czeka na Twoją decyzję na karcie powyżej. Zdecyduj na niej, a potem wyślij tę wiadomość ponownie.", "This agent waits for your decision on the card above. Decide on it, and then send this message again.");
const status = (text: string) => ({ type: "data-status", data: { text }, transient: true }) as UIMessageChunk;

/** Does the tasks. Only one worker may run at a time: at the start it closes everything that an earlier one left behind. */
export async function startWorker(store: HubStore, { concurrency = 2, desk = 2, choose = route, person = actingFor, hubCall, limitMs, tidyMs = TIDY_MS }: { concurrency?: number; limitMs?: number; desk?: number; tidyMs?: number; person?: typeof actingFor; hubCall?: ModelCall; choose?: (...args: Parameters<typeof route>) => Promise<Matter[]> } = {}) {
  const redis = connect({ patient: true });
  const listener = connect({ patient: true, listens: true });
  const tasks = new Tasks(store, redis);
  const { log } = tasks;
  const name = crypto.randomUUID();
  if (!(await redis.set(ALIVE, name, "PX", BEAT_MS * 3, "NX"))) {
    await tasks.close();
    listener.disconnect();
    throw new Error("Another worker is already running");
  }
  const beat = setInterval(() => void redis.set(ALIVE, name, "PX", BEAT_MS * 3).catch(() => {}), BEAT_MS);
  const over = async (run: RunRecord) => {
    await tasks.next(run.conversationId);
    await log.changed(run.conversationId);
  };

  const taken = ({ route: decision, text }: Matter) => ({ route: decision, agentId: decision.agentId ?? ("hub" as const), ...(text && { request: text }) });
  /** Makes a task of each matter, with its answer right after the given one. */
  async function add(after: RunRecord, matters: Matter[]): Promise<void> {
    const rest = matters.map((m): RunRecord => ({ id: generateId(), conversationId: after.conversationId, messageId: generateId(), context: after.context, language: after.language, status: "queued", startedAt: new Date().toISOString(), ms: 0, steps: [], ...taken(m) }));
    await store.split(after, rest);
    for (const one of rest) await tasks.enqueue(one);
  }

  /** Finds out whose the message is. Other matters of the same message become tasks of their own. */
  async function assign(run: RunRecord, signal: AbortSignal): Promise<RunRecord> {
    await log.append(run.id, status(say("Wybieram agenta.", "Choosing an agent.")));
    const [asked, person] = await Promise.all([store.messages(run.conversationId), store.ownerOf(run.conversationId)]);
    const [first, ...others] = await asUsage({ run: run.id, person: person ?? undefined, source: "web" }, () => choose(untilQuestion(asked ?? [], run.messageId!), run.context ?? {}, signal));
    signal.throwIfAborted();
    const mine: RunRecord = { ...run, status: "running", ...taken(first!) };
    await store.saveRun(mine);
    const saved = await store.message(run.conversationId, run.messageId!);
    if (saved) await store.saveMessage(run.conversationId, { ...saved, metadata: { agentId: mine.agentId, runId: run.id, ...(first!.text && { asked: first!.text }) } });
    if (others.length) await add(mine, others);
    await over(mine);
    return mine;
  }

  /** By the user. A task that only loses its worker stays in the queue for the next one. */
  const stopped = (signal: AbortSignal) => signal.aborted && signal.reason !== SHUTDOWN;

  /** Returns the task when it has to go to the queue of the agents. */
  async function work(run: RunRecord, signal: AbortSignal): Promise<RunRecord | void> {
    let mine = run;
    if (!mine.route) {
      try {
        mine = await assign(mine, signal);
        signal.throwIfAborted();
      } catch (error) {
        if (!signal.aborted) throw error;
        return settle(store, log, mine, signal.reason === SHUTDOWN ? "interrupted" : "aborted");
      }
      if (mine.agentId !== "hub") {
        const waiting: RunRecord = { ...mine, status: "queued" };
        await store.saveRun(waiting);
        if (stopped(signal)) return void (await tasks.drop(waiting));
        return waiting;
      }
    }
    const entry = mine.agentId === "hub" ? "go" : await store.enter(mine);
    if (entry === "park" && stopped(signal)) return void (await tasks.drop(mine));
    if (entry === "park") return log.append(mine.id, status(say("Czeka, aż ten agent skończy poprzednią sprawę.", "Waits until this agent finishes the previous matter.")));
    const messages = await store.messages(mine.conversationId);
    if (!messages) return;
    const chunks = turnStream({ run: mine, messages, person, limitMs, refusal: entry === "card" ? cardFirst() : undefined, hub: { stop: (id) => tasks.stop(id), start: (work) => add(mine, work.map(({ agentId, send }) => ({ route: { decision: "handoff", agentId, by: "model", reason: say("Zlecone przez hub.", "Given by the hub."), ms: 0 }, text: send }))), ...(hubCall && { call: hubCall }) } }, signal, store) as unknown as AsyncIterable<UIMessageChunk>;
    for await (const chunk of chunks) await log.append(mine.id, chunk);
    await log.end(mine.id);
  }

  const running = new Map<string, Set<() => void>>();
  const serve = (queue: string, atOnce: number) => {
    // BullMQ passes the signal only to a function that declares three parameters, and one with a default value does not count.
    const worker = new Worker<TaskData>(queue, async (job, token, signal) => {
      const { runId } = job.data;
      // Before the claim: a Stop that comes right after it must find the task here. A task may be delivered twice.
      const stop = () => void worker.cancelJob(job.id!);
      const stops = running.get(runId) ?? new Set();
      running.set(runId, stops.add(stop));
      const forget = () => { stops.delete(stop); if (!stops.size && running.get(runId) === stops) running.delete(runId); };
      const run = await store.claim(runId).then((mine) => (mine ? store.run(runId) : null)).catch(async (error: Error) => {
        forget();
        // The database is away. Nothing has begun yet, and only one claim succeeds, so the task can wait for its return.
        console.error("Claim:", error.message);
        await job.moveToDelayed(Date.now() + DATABASE_AWAY_MS, token);
        throw new DelayedError();
      });
      if (!run) {
        forget();
        throw new UnrecoverableError("This task has already been taken or stopped");
      }
      return inLanguage(run.language ?? "pl", async () => {
      let onward: RunRecord | void = undefined;
      try {
        await log.changed(run.conversationId);
        onward = await work(run, signal!);
      } finally {
        forget();
        const now = await store.run(runId);
        if (now) await over(now);
      }
      if (onward && (await store.run(runId))?.status === "queued") {
        await log.append(runId, status(say("Czeka w kolejce.", "Waits in the queue.")));
        await tasks.enqueue(onward);
      }
      });
    }, { connection: redis, concurrency: atOnce, maxStalledCount: 0, autorun: false });
    worker.on("error", (error) => console.error("Worker:", error.message));
    return worker;
  };
  const workers = [serve(QUEUE, concurrency), serve(DESK, desk)];

  /** Stop may arrive just after the task went back to a queue, and the task may leave the queue while we look. */
  const stop = async (runId: string) => {
    const waits = async () => { const run = await store.run(runId); return run?.status === "queued" && (await tasks.drop(run)); };
    if (await waits()) return;
    for (const end of running.get(runId) ?? []) end();
    await waits();
  };
  listener.on("message", (_channel, runId) => void stop(runId).catch((error: Error) => console.error("Stop:", error.message)));

  let missing = new Set<string>();
  /** Closes the tasks that nobody works on: after a crash of the worker, or when the database was away as a task began or ended. */
  async function tidy(starting: boolean): Promise<void> {
    const seen = new Set<string>();
    // A task on its way between the database and the queue is missing for a moment, so it has to be missed twice.
    const lost = (run: RunRecord) => { seen.add(run.id); return missing.has(run.id); };
    const close = async (run: RunRecord) => { await settle(store, log, run, "interrupted"); await over(run); };
    for (const run of await store.active()) if (run.status === "running" && !running.has(run.id) && (lost(run) || starting)) await close(run);
    // Read again: the ones that have just ended let in those that waited for them.
    const known = await tasks.waiting();
    for (const run of await store.active()) {
      if (run.status !== "queued" || running.has(run.id) || known.has(run.id)) continue;
      if (await store.parked(run.id)) await tasks.next(run.conversationId);
      else if (lost(run) && (await store.drop(run.id))) await close(run);
    }
    missing = seen;
  }
  let tidying: Promise<void> | undefined;
  try {
    await listener.subscribe(CANCEL);
    await tidy(true);
  } catch (error) {
    clearInterval(beat);
    await Promise.all(workers.map((worker) => worker.close()));
    await redis.del(ALIVE).catch(() => {});
    await tasks.close();
    listener.disconnect();
    throw error;
  }
  for (const worker of workers) void worker.run();
  const tidier = setInterval(() => void (tidying ??= tidy(false).catch((error: Error) => console.error("Tidy:", error.message)).finally(() => { tidying = undefined; })), tidyMs);

  return {
    async close() {
      clearInterval(beat);
      clearInterval(tidier);
      await tidying;
      for (const worker of workers) worker.cancelAllJobs(SHUTDOWN);
      await Promise.all(workers.map((worker) => worker.close()));
      await redis.del(ALIVE).catch(() => {});
      await tasks.close();
      listener.disconnect();
    },
  };
}
