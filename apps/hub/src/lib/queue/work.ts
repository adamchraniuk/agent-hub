import { generateId, type UIMessageChunk } from "ai";
import { UnrecoverableError, Worker } from "bullmq";
import { say } from "language";
import { inLanguage } from "language/server";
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
const DESK_AT_ONCE = 2;
const cardFirst = () => say("Ten agent czeka na Twoją decyzję na karcie powyżej. Zdecyduj na niej, a potem wyślij tę wiadomość ponownie.", "This agent waits for your decision on the card above. Decide on it, and then send this message again.");
const status = (text: string) => ({ type: "data-status", data: { text }, transient: true }) as UIMessageChunk;

/** Does the tasks. Only one worker may run at a time: at the start it closes everything that an earlier one left behind. */
export async function startWorker(store: HubStore, { concurrency = 2, choose = route, person = actingFor, hubCall }: { concurrency?: number; person?: typeof actingFor; hubCall?: ModelCall; choose?: (...args: Parameters<typeof route>) => Promise<Matter[]> } = {}) {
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
    store.split(after, rest);
    for (const one of rest) await tasks.enqueue(one);
  }

  /** Finds out whose the message is. Other matters of the same message become tasks of their own. */
  async function assign(run: RunRecord, signal: AbortSignal): Promise<RunRecord> {
    await log.append(run.id, status(say("Wybieram agenta.", "Choosing an agent.")));
    const [first, ...others] = await choose(untilQuestion(store.messages(run.conversationId) ?? [], run.messageId!), run.context ?? {}, signal);
    signal.throwIfAborted();
    const mine: RunRecord = { ...run, status: "running", ...taken(first!) };
    store.saveRun(mine);
    const saved = store.message(run.conversationId, run.messageId!);
    if (saved) store.saveMessage(run.conversationId, { ...saved, metadata: { agentId: mine.agentId, runId: run.id, ...(first!.text && { asked: first!.text }) } });
    if (others.length) await add(mine, others);
    await over(mine);
    return mine;
  }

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
        store.saveRun(waiting);
        return waiting;
      }
    }
    const entry = mine.agentId === "hub" ? "go" : store.enter(mine);
    if (entry === "park") return log.append(mine.id, status(say("Czeka, aż ten agent skończy poprzednią sprawę.", "Waits until this agent finishes the previous matter.")));
    const messages = store.messages(mine.conversationId);
    if (!messages) return;
    const chunks = turnStream({ run: mine, messages, person, refusal: entry === "card" ? cardFirst() : undefined, hub: { stop: (id) => tasks.stop(id), start: (work) => add(mine, work.map(({ agentId, send }) => ({ route: { decision: "handoff", agentId, by: "model", reason: say("Zlecone przez hub.", "Given by the hub."), ms: 0 }, text: send }))), ...(hubCall && { call: hubCall }) } }, signal, store) as unknown as AsyncIterable<UIMessageChunk>;
    for await (const chunk of chunks) await log.append(mine.id, chunk);
    await log.end(mine.id);
  }

  const running = new Map<string, () => void>();
  const serve = (queue: string, atOnce: number) => {
    // BullMQ passes the signal only to a function that declares three parameters, and one with a default value does not count.
    const worker = new Worker<TaskData>(queue, async (job, _token, signal) => {
      const { runId } = job.data;
      if (!store.claim(runId)) throw new UnrecoverableError("This task has already been taken or stopped");
      running.set(runId, () => void worker.cancelJob(job.id!));
      return inLanguage(store.run(runId)!.language ?? "pl", async () => {
      let onward: RunRecord | void = undefined;
      try {
        await log.changed(store.run(runId)!.conversationId);
        onward = await work(store.run(runId)!, signal!);
      } finally {
        running.delete(runId);
        const now = store.run(runId);
        if (now) await over(now);
      }
      if (onward && store.run(runId)?.status === "queued") {
        await log.append(runId, status(say("Czeka w kolejce.", "Waits in the queue.")));
        await tasks.enqueue(onward);
      }
      });
    }, { connection: redis, concurrency: atOnce, maxStalledCount: 0, autorun: false });
    worker.on("error", (error) => console.error("Worker:", error.message));
    return worker;
  };
  const workers = [serve(QUEUE, concurrency), serve(DESK, DESK_AT_ONCE)];

  listener.on("message", (_channel, runId) => {
    // Stop may arrive just after the task went back to a queue.
    if (store.run(runId)?.status === "queued") void tasks.drop(store.run(runId)!).catch((error: Error) => console.error("Stop:", error.message));
    else running.get(runId)?.();
  });
  await listener.subscribe(CANCEL);

  for (const run of store.active()) if (run.status === "running") { await settle(store, log, run, "interrupted"); await over(run); }
  // A task written down just before a crash may never have reached the queue.
  const known = await tasks.waiting();
  for (const run of store.active()) {
    if (known.has(run.id)) continue;
    if (store.parked(run.id)) await tasks.next(run.conversationId);
    else if (store.drop(run.id)) { await settle(store, log, run, "interrupted"); await over(run); }
  }
  for (const worker of workers) void worker.run();

  return {
    async close() {
      clearInterval(beat);
      for (const worker of workers) worker.cancelAllJobs(SHUTDOWN);
      await Promise.all(workers.map((worker) => worker.close()));
      await redis.del(ALIVE).catch(() => {});
      await tasks.close();
      listener.disconnect();
    },
  };
}
