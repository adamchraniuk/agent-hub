import { generateId } from "ai";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import type { AgentId, RunRecord, TalkEvent, TurnContext } from "../contract";
import { Conflict, NotFound, Unavailable } from "../respond";
import type { HubStore } from "../store/db";
import { textOf, untilQuestion } from "../stream/thread";
import { RunLog } from "./log";
import { ALIVE, CANCEL, connect, DAY, DESK, QUEUE } from "./redis";
import { settle } from "./settle";
import { watch, WORKER_DOWN } from "./watch";

export interface TaskData {
  runId: string;
}

const TITLE = 80;
const CONNECT_MS = 1500;
const NO_REDIS = "Kolejka zadań nie działa. Uruchom hub poleceniem „bun run start”.";

/** Hands tasks over to the worker, follows them and stops them. */
export class Tasks {
  readonly log: RunLog;
  private readonly queue: Queue<TaskData>;
  private readonly desk: Queue<TaskData>;

  constructor(private readonly store: HubStore, private readonly redis: Redis = connect()) {
    this.log = new RunLog(redis);
    const [queue, desk] = [QUEUE, DESK].map((name) => new Queue<TaskData>(name, { connection: redis, defaultJobOptions: { attempts: 1, removeOnComplete: { age: DAY }, removeOnFail: { age: DAY } } }).on("error", () => {}));
    this.queue = queue!;
    this.desk = desk!;
  }

  private async ready(): Promise<void> {
    for (let left = CONNECT_MS; this.redis.status !== "ready" && left > 0; left -= 50) await new Promise((done) => setTimeout(done, 50));
    const alive = await this.redis.exists(ALIVE).catch(() => { throw new Unavailable(NO_REDIS); });
    if (!alive) throw new Unavailable(WORKER_DOWN);
  }

  /** A task may be queued again: for its agent, once the hub has chosen one, and after it waited for that agent. */
  async enqueue({ id: runId, agentId }: Pick<RunRecord, "id" | "agentId">): Promise<void> {
    await (agentId === "hub" ? this.desk : this.queue).add("turn", { runId }, { jobId: `${runId}-${generateId()}` });
  }

  /** Ids of the tasks that Redis still holds. */
  async waiting(): Promise<Set<string>> {
    const jobs = await Promise.all([this.queue, this.desk].map((q) => q.getJobs(["waiting", "active", "delayed", "prioritized"])));
    return new Set(jobs.flat().map((job) => job.data.runId));
  }

  private async start(run: RunRecord): Promise<string> {
    try {
      await this.enqueue(run);
    } catch {
      await settle(this.store, this.log, run, "interrupted").catch(() => this.store.saveRun({ ...run, status: "error", error: NO_REDIS }));
      throw new Unavailable(NO_REDIS);
    }
    await this.log.changed(run.conversationId);
    return run.id;
  }

  private create(rest: Pick<RunRecord, "conversationId" | "messageId"> & Partial<RunRecord>): RunRecord {
    return { id: generateId(), agentId: "hub", route: null, status: "queued", startedAt: new Date().toISOString(), ms: 0, steps: [], ...rest };
  }

  async ask({ id, text, context, owner }: { id: string; text: string; context: TurnContext; owner: string }): Promise<string> {
    await this.ready();
    const run = this.create({ conversationId: id, messageId: generateId(), context, request: text });
    this.store.ask(run, { id: generateId(), role: "user", parts: [{ type: "text", text }] }, text.slice(0, TITLE), owner);
    return this.start(run);
  }

  async decide({ conversationId, messageId, approvalId, approved }: { conversationId: string; messageId: string; approvalId: string; approved: boolean }): Promise<string> {
    await this.ready();
    const agentId = this.store.message(conversationId, messageId)?.metadata?.agentId;
    if (!agentId || agentId === "hub") throw new NotFound("Nie ma takiej karty.");
    const run = this.create({ conversationId, messageId, agentId, decides: true, request: approved ? "Potwierdzenie na karcie" : "Odmowa na karcie", route: { decision: "stay", agentId, by: "rule", reason: "Odpowiedź na kartę tego agenta.", ms: 0 } });
    this.store.decide(run, approvalId, approved);
    return this.start(run);
  }

  /** Writes an answer again: with the same agent, or with the one that the user chose. */
  async again(runId: string, chosen?: AgentId): Promise<string> {
    const old = this.store.run(runId);
    if (!old?.messageId) throw new NotFound("Tej odpowiedzi nie da się powtórzyć. Wyślij wiadomość jeszcze raz.");
    await this.ready();
    const message = this.store.message(old.conversationId, old.messageId);
    const question = untilQuestion(this.store.messages(old.conversationId) ?? [], old.messageId).at(-1);
    if (!message || !question) throw new Conflict("Tej odpowiedzi już nie ma.");
    const agentId = chosen ?? (old.agentId === "hub" ? undefined : old.agentId);
    const run = this.create({
      conversationId: old.conversationId, messageId: old.messageId, context: old.context, request: message.metadata?.asked ?? textOf(question),
      ...(agentId && { agentId, route: { decision: agentId === old.agentId ? "stay" as const : "handoff" as const, agentId, by: "rule" as const, reason: chosen ? "Agent wybrany ręcznie." : "Powtórzone na Twoją prośbę.", ms: 0 } }),
    });
    this.store.again(run);
    return this.start(run);
  }

  watch(conversationId: string, closed: AbortSignal): AsyncGenerator<TalkEvent> {
    return watch(this.store, this.redis, conversationId, closed);
  }

  /** Lets in the tasks that waited for an agent which is free now. */
  async next(conversationId: string): Promise<void> {
    for (const id of this.store.release(conversationId)) await this.enqueue(this.store.run(id)!);
  }

  /** Ends a task that nobody has begun. False when it is already in work or over. */
  async drop(run: RunRecord): Promise<boolean> {
    if (!this.store.drop(run.id)) return false;
    await settle(this.store, this.log, run, "aborted");
    await this.next(run.conversationId);
    await this.log.changed(run.conversationId);
    return true;
  }
  private async halt(run: RunRecord): Promise<void> {
    if (!(await this.drop(run))) await this.redis.publish(CANCEL, run.id).catch(() => { throw new Unavailable(NO_REDIS); });
  }
  async stop(runId: string): Promise<boolean> {
    const run = this.store.active().find((r) => r.id === runId);
    if (run) await this.halt(run);
    return !!run;
  }
  async stopAll(conversationId: string): Promise<void> {
    // The newest first, so that stopping one does not let in the next.
    for (const run of this.store.active(conversationId).toReversed()) await this.halt(run);
  }

  async close(): Promise<void> {
    await Promise.all([this.queue.close(), this.desk.close()]);
    this.redis.disconnect();
  }
}

