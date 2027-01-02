import { generateId } from "ai";
import { Queue } from "bullmq";
import { say, spoken } from "language";
import type { Redis } from "ioredis";
import { type AppId, APPS } from "../apps";
import { config } from "../config";
import { type AgentId, type CardAct, type FileRef, type HubLoad, isActive, type RunRecord, type TalkEvent, type TurnContext } from "../contract";
import { Conflict, NotFound, Unavailable } from "../respond";
import { requestOf, titleOf } from "../files";
import type { HubStore } from "../store/db";
import { actOf, filesOf, textOf, untilQuestion } from "../stream/thread";
import { RunLog } from "./log";
import { ALIVE, CANCEL, connect, DAY, DESK, QUEUE } from "./redis";
import { settle } from "./settle";
import { watch, workerDown } from "./watch";

export interface TaskData {
  runId: string;
}

const TITLE = 80;
const MAX_REQUEST = 4500;
const CONNECT_MS = 1500;
const noRedis = () => say("Kolejka zadań nie działa. Uruchom hub poleceniem „bun run start”.", "The queue of tasks is not running. Start the hub with “bun run start”.");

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

  private async connected(): Promise<boolean> {
    for (let left = CONNECT_MS; this.redis.status !== "ready" && left > 0; left -= 50) await new Promise((done) => setTimeout(done, 50));
    return this.redis.status === "ready";
  }

  private async ready(): Promise<void> {
    await this.connected();
    const alive = await this.redis.exists(ALIVE).catch(() => { throw new Unavailable(noRedis()); });
    if (!alive) throw new Unavailable(workerDown());
  }

  /** A task may be queued again: for its agent, once the hub has chosen one, and after it waited for that agent. */
  async enqueue({ id: runId, agentId }: Pick<RunRecord, "id" | "agentId">): Promise<void> {
    await (agentId === "hub" ? this.desk : this.queue).add("turn", { runId }, { jobId: `${runId}-${generateId()}` });
  }

  /** The places come from the queues themselves: a task may be "running" in the database after its worker has crashed. */
  async load(): Promise<Omit<HubLoad, "tasks">> {
    const { agents, hub } = config.places();
    const read = async () => Promise.all([this.redis.exists(ALIVE), this.queue.getActiveCount(), this.desk.getActiveCount()]);
    const found = (await this.connected()) ? await read().catch(() => null) : null;
    const [alive, forAgents, forHub] = found ?? [0, 0, 0];
    return { redis: !!found, worker: !!alive, places: { agents: { taken: forAgents, of: agents }, hub: { taken: forHub, of: hub } } };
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
      await settle(this.store, this.log, run, "interrupted").catch(() => this.store.saveRun({ ...run, status: "error", error: noRedis() }));
      throw new Unavailable(noRedis());
    }
    await this.log.changed(run.conversationId);
    return run.id;
  }

  private create(rest: Pick<RunRecord, "conversationId" | "messageId"> & Partial<RunRecord>): RunRecord {
    return { id: generateId(), agentId: "hub", route: null, status: "queued", startedAt: new Date().toISOString(), ms: 0, steps: [], language: spoken(), ...rest };
  }

  async ask({ id, text, files = [], act, context, owner, app }: { id: string; text: string; files?: FileRef[]; act?: CardAct; context: TurnContext; owner: string; /** Written in it, so the message is for its agent and nobody has to choose. */ app?: AppId }): Promise<string> {
    const agentId = app && APPS[app].agent;
    if (agentId && [...files, ...(act ? [act] : [])].some((one) => one.agentId !== agentId)) throw new Conflict(say("To jest dla innego agenta niż ta aplikacja.", "This is for another agent than that of this app."));
    await this.ready();
    const run = this.create({ conversationId: id, messageId: generateId(), context, ...(agentId && { agentId, route: { decision: "stay", agentId, by: "rule", reason: say("Wiadomość napisana w aplikacji tego agenta.", "A message written in the app of this agent."), ms: 0 } }), request: requestOf(say, text, files).slice(0, MAX_REQUEST) });
    await this.store.ask(run, { id: generateId(), role: "user", parts: [...(text ? [{ type: "text" as const, text }] : []), ...(files.length ? [{ type: "data-files" as const, data: files }] : []), ...(act ? [{ type: "data-act" as const, data: act }] : [])] }, titleOf(text, files).slice(0, TITLE), owner);
    return this.start(run);
  }

  async decide({ conversationId, messageId, approvalId, approved }: { conversationId: string; messageId: string; approvalId: string; approved: boolean }): Promise<string> {
    await this.ready();
    const agentId = (await this.store.message(conversationId, messageId))?.metadata?.agentId;
    if (!agentId || agentId === "hub") throw new NotFound(say("Nie ma takiej karty.", "There is no such card."));
    const run = this.create({ conversationId, messageId, agentId, decides: true, request: approved ? say("Potwierdzenie na karcie", "Confirmed on the card") : say("Odmowa na karcie", "Refused on the card"), route: { decision: "stay", agentId, by: "rule", reason: say("Odpowiedź na kartę tego agenta.", "An answer to the card of this agent."), ms: 0 } });
    await this.store.decide(run, approvalId, approved);
    return this.start(run);
  }

  /** Writes an answer again: with the same agent, or with the one that the user chose. */
  async again(runId: string, chosen?: AgentId): Promise<string> {
    const old = await this.store.run(runId);
    if (!old?.messageId) throw new NotFound(say("Tej odpowiedzi nie da się powtórzyć. Wyślij wiadomość jeszcze raz.", "This answer cannot be repeated. Send the message once more."));
    await this.ready();
    const message = await this.store.message(old.conversationId, old.messageId);
    const question = untilQuestion((await this.store.messages(old.conversationId)) ?? [], old.messageId).at(-1);
    if (!message || !question) throw new Conflict(say("Tej odpowiedzi już nie ma.", "This answer no longer exists."));
    const files = filesOf(question);
    if (files[0] && chosen && chosen !== files[0].agentId) throw new Conflict(say("Ten agent nie przyjmuje plików z tej wiadomości.", "This agent does not take the files of this message."));
    const act = actOf(question);
    if (act && chosen && chosen !== act.agentId) throw new Conflict(say("To przycisk z karty innego agenta.", "This is a button on the card of another agent."));
    const agentId = chosen ?? (old.agentId === "hub" ? undefined : old.agentId);
    const run = this.create({
      conversationId: old.conversationId, messageId: old.messageId, context: old.context, request: message.metadata?.asked ?? requestOf(say, textOf(question), files).slice(0, MAX_REQUEST),
      // Chosen anew, the whole message would go to the other agents a second time.
      ...(!agentId && message.metadata?.asked && old.route && { route: { ...old.route, ms: 0 } }),
      ...(agentId && { agentId, route: { decision: agentId === old.agentId ? "stay" as const : "handoff" as const, agentId, by: "rule" as const, reason: chosen ? say("Agent wybrany ręcznie.", "Agent chosen by hand.") : say("Powtórzone na Twoją prośbę.", "Repeated at your request."), ms: 0 } }),
    });
    await this.store.again(run);
    return this.start(run);
  }

  watch(conversationId: string, closed: AbortSignal): AsyncGenerator<TalkEvent> {
    return watch(this.store, this.redis, conversationId, closed);
  }

  /** Lets in the tasks that waited for an agent which is free now. */
  async next(conversationId: string): Promise<void> {
    for (const id of await this.store.release(conversationId)) {
      const run = await this.store.run(id);
      if (run) await this.enqueue(run);
    }
  }

  /** Ends a task that nobody has begun. False when it is already in work or over. */
  async drop(run: RunRecord): Promise<boolean> {
    if (!(await this.store.drop(run.id))) return false;
    await settle(this.store, this.log, run, "aborted");
    await this.next(run.conversationId);
    await this.log.changed(run.conversationId);
    return true;
  }
  private async halt(run: RunRecord): Promise<void> {
    if (!(await this.drop(run))) await this.redis.publish(CANCEL, run.id).catch(() => { throw new Unavailable(noRedis()); });
  }
  async stop(runId: string): Promise<boolean> {
    const run = await this.store.run(runId);
    if (!run || !isActive(run.status)) return false;
    await this.halt(run);
    return true;
  }
  async stopAll(conversationId: string): Promise<void> {
    // The newest first, so that stopping one does not let in the next.
    for (const run of (await this.store.active(conversationId)).toReversed()) await this.halt(run);
  }

  async close(): Promise<void> {
    await Promise.all([this.queue.close(), this.desk.close()]);
    this.redis.disconnect();
  }
}

