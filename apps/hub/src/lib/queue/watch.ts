import type { UIMessageChunk } from "ai";
import { sayIn, spoken } from "language";
import type { Redis } from "ioredis";
import type { HubMessage, RunRecord, TalkEvent, TaskView } from "../contract";
import type { HubStore } from "../store/db";
import { fold, noteOf } from "./fold";
import { chunkOf, type Entry, runKey, talkKey } from "./log";
import { ALIVE } from "./redis";

const IDLE_MS = 1000;
/** Fast answers come in many small pieces; the page needs no more than a few pictures a second. */
const PAUSE_MS = 80;
export const workerDown = (say = sayIn(spoken())) => say("Program wykonujący zadania nie działa. Uruchom hub poleceniem „bun run start”.", "The program that does the tasks is not running. Start the hub with “bun run start”.");

interface Followed {
  run: RunRecord;
  saved: HubMessage;
  chunks: UIMessageChunk[];
  cursor: string;
}

/** The conversation as the page should show it: all of it first, then every change, until the page closes. */
export async function* watch(store: HubStore, redis: Redis, conversationId: string, closed: AbortSignal): AsyncGenerator<TalkEvent> {
  if (closed.aborted) return;
  // A blocking read holds its connection, so each page needs its own.
  const reader = redis.duplicate({ enableOfflineQueue: true });
  reader.on("error", () => {});
  // A quiet conversation gives nothing to yield, so closing the page has to end the waiting read itself.
  const leave = () => reader.disconnect();
  closed.addEventListener("abort", leave, { once: true });
  let down = false;
  // Asked once: a later step of the generator may run outside the request that knows the language.
  const say = sayIn(spoken());
  const viewOf = ({ run, chunks }: Followed): TaskView => ({
    id: run.id, messageId: run.messageId!, agentId: run.agentId, waiting: run.status === "queued",
    note: down ? workerDown(say) : (noteOf(chunks) ?? say("Czeka w kolejce.", "Waits in the queue.")),
  });
  try {
    const newest = (await reader.xrevrange(talkKey(conversationId), "+", "-", "COUNT", 1)) as Entry[];
    let talkCursor = newest[0]?.[0] ?? "0";
    let followed: Followed[] = [];

    const load = async (): Promise<TalkEvent | null> => {
      const talk = await store.talk(conversationId);
      if (!talk) return null;
      const { messages, runs } = talk;
      followed = await Promise.all(runs.flatMap((run) => {
        const saved = messages.find((m) => m.id === run.messageId);
        if (!saved) return [];
        return [(async () => {
          const entries = (await reader.xrange(runKey(run.id), "-", "+")) as Entry[];
          return { run, saved, chunks: entries.map(chunkOf).filter((c) => c !== null), cursor: entries.at(-1)?.[0] ?? "0" };
        })()];
      }));
      const now = await Promise.all(messages.map((m) => { const f = followed.find((x) => x.saved.id === m.id); return f ? fold(f.chunks, f.saved) : m; }));
      return { type: "state", messages: now, tasks: followed.map(viewOf) };
    };

    const first = await load();
    if (!first) return;
    yield first;
    while (!closed.aborted) {
      const found = (await reader.xread("COUNT", 500, "BLOCK", IDLE_MS, "STREAMS", talkKey(conversationId), ...followed.map((f) => runKey(f.run.id)), talkCursor, ...followed.map((f) => f.cursor))) as [string, Entry[]][] | null;
      if (!found) {
        const alive = await redis.exists(ALIVE).catch(() => 0);
        if (!followed.length || !alive === down) continue;
        down = !alive;
        const next = await load();
        if (!next) return;
        yield next;
        continue;
      }
      let changed = false;
      for (const [key, entries] of found) {
        if (key === talkKey(conversationId)) {
          talkCursor = entries.at(-1)![0];
          changed = true;
          continue;
        }
        const one = followed.find((f) => runKey(f.run.id) === key)!;
        one.cursor = entries.at(-1)![0];
        one.chunks.push(...entries.map(chunkOf).filter((c) => c !== null));
        if (!changed) yield { type: "answer", message: await fold(one.chunks, one.saved), task: viewOf(one) };
      }
      if (changed) {
        const next = await load();
        if (!next) return;
        yield next;
      }
      await new Promise((done) => setTimeout(done, PAUSE_MS));
    }
  } catch (error) {
    if (!closed.aborted) throw error;
  } finally {
    closed.removeEventListener("abort", leave);
    reader.disconnect();
  }
}
