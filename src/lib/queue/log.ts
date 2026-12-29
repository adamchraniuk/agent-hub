import type { UIMessageChunk } from "ai";
import type { Redis } from "ioredis";
import { DAY } from "./redis";

const END = "end";
const TALK_LENGTH = 20;
export const runKey = (runId: string) => `hub:run:${runId}`;
export const talkKey = (conversationId: string) => `hub:talk:${conversationId}`;
export type Entry = [id: string, fields: string[]];
/** Null marks the end of the task. */
export const chunkOf = ([, fields]: Entry): UIMessageChunk | null => (fields[1] === END ? null : (JSON.parse(fields[1]!) as UIMessageChunk));

/** Everything a task has written so far, so that a page opened later can catch up and then follow it live. */
export class RunLog {
  constructor(private readonly redis: Redis) {}

  async append(runId: string, chunk: UIMessageChunk): Promise<void> {
    await this.redis.xadd(runKey(runId), "*", "chunk", JSON.stringify(chunk));
  }

  async end(runId: string): Promise<void> {
    await this.redis.multi().xadd(runKey(runId), "*", "chunk", END).expire(runKey(runId), DAY).exec();
  }

  /** A repeated answer has a new task, so its log never mixes with the earlier one. */
  async all(runId: string): Promise<UIMessageChunk[]> {
    return ((await this.redis.xrange(runKey(runId), "-", "+")) as Entry[]).map(chunkOf).filter((c) => c !== null);
  }

  /** Tells the open pages that the saved conversation has changed. */
  async changed(conversationId: string): Promise<void> {
    await this.redis.multi().xadd(talkKey(conversationId), "MAXLEN", TALK_LENGTH, "*", "changed", "1").expire(talkKey(conversationId), DAY).exec();
  }
}
