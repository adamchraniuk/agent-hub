import type { Identity } from "auth-client";
import { generateId } from "ai";
import { type Database, json, openDatabase, type Queries } from "database";
import { say } from "language";
import { inLanguage } from "language/server";
import { type AgentId, type TrailRequest, confirmedOrder, ACTIVE, linkTo, type HubMessage, type Review, type RunRecord, type RunStatus } from "../contract";
import { startOf } from "../period";
import { Conflict, NotFound } from "../respond";
import { lastCard, openPlot } from "../stream/thread";
import { ArtifactStore, type Joined } from "./artifacts";
import { LaterStore } from "./later";
import { MonitoringStore } from "./monitoring";
import { SkillStore } from "./skills";

export interface ConversationRow {
  id: string;
  title: string;
  updatedAt: string;
  active: boolean;
  /** Those that answered in it, or are about to. */
  agents: AgentId[];
}

/** A message is kept as json, not jsonb: agents sign parts of it, so the order of its fields must not change. */
export const MIGRATIONS = [
  `CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL, owner TEXT);
   CREATE INDEX conversations_by_owner ON conversations (owner, updated_at DESC);
   CREATE TABLE messages (conversation_id TEXT NOT NULL REFERENCES conversations ON DELETE CASCADE, id TEXT NOT NULL, turn INTEGER NOT NULL, slot INTEGER NOT NULL, content JSON NOT NULL, PRIMARY KEY (conversation_id, id));
   CREATE TABLE runs (
     seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations ON DELETE CASCADE, agent_id TEXT NOT NULL,
     started_at TIMESTAMPTZ NOT NULL, status TEXT NOT NULL, parked BOOLEAN NOT NULL DEFAULT false, place INTEGER NOT NULL, record JSONB NOT NULL,
     mark TEXT, review JSONB, fixed BOOLEAN NOT NULL DEFAULT false);
   CREATE INDEX runs_by_time ON runs (started_at DESC, seq DESC);
   CREATE INDEX runs_by_conversation ON runs (conversation_id, status);
   CREATE INDEX runs_at_work ON runs (place, seq) WHERE status IN ('queued', 'running');
   CREATE INDEX runs_marked ON runs (started_at DESC) WHERE mark IS NOT NULL;
   CREATE INDEX runs_by_skill ON runs USING GIN ((record -> 'skills') jsonb_path_ops);
   CREATE TABLE skills (id TEXT PRIMARY KEY, version INTEGER NOT NULL, enabled BOOLEAN NOT NULL, agents TEXT[] NOT NULL, owner TEXT, shared BOOLEAN NOT NULL);
   CREATE INDEX skills_by_owner ON skills (owner);
   CREATE TABLE skill_versions (skill_id TEXT NOT NULL REFERENCES skills, version INTEGER NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL, content TEXT NOT NULL, note TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (skill_id, version));`,
  `CREATE TABLE artifacts (
     id TEXT PRIMARY KEY, owner TEXT NOT NULL, agent_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL, renamed BOOLEAN NOT NULL DEFAULT false,
     version INTEGER NOT NULL, updated_at TIMESTAMPTZ NOT NULL, UNIQUE (owner, agent_id, kind, key));
   CREATE INDEX artifacts_by_owner ON artifacts (owner, updated_at DESC);
   CREATE TABLE artifact_versions (artifact_id TEXT NOT NULL REFERENCES artifacts ON DELETE CASCADE, version INTEGER NOT NULL, content JSON, conversation_id TEXT, run_id TEXT, created_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (artifact_id, version));`,
  `CREATE TABLE put_off (owner TEXT NOT NULL, kind TEXT NOT NULL, thing TEXT NOT NULL, many INTEGER NOT NULL, until DATE NOT NULL, PRIMARY KEY (owner, kind, thing));`,
  `ALTER TABLE conversations ADD COLUMN agents TEXT[] NOT NULL DEFAULT '{}';
   UPDATE conversations SET agents = found.agents FROM (
     SELECT conversation_id, array_agg(DISTINCT agent_id) AS agents FROM (
       SELECT conversation_id, agent_id FROM runs
       UNION SELECT conversation_id, content -> 'metadata' ->> 'agentId' FROM messages WHERE content -> 'metadata' ->> 'continued' = 'true') AS answers
     WHERE agent_id <> 'hub' GROUP BY conversation_id) AS found WHERE found.conversation_id = id;`,
];
export const openHubDatabase = (url?: string) => openDatabase({ schema: "hub", migrations: MIGRATIONS, url });

/** For one person, so that nobody takes the whole queue. */
const MAX_OPEN = 12;
const MAX_MESSAGES = 300;
const noConversation = () => say("Nie ma takiej rozmowy.", "There is no such conversation.");
const tooLong = () => new Conflict(say("Ta rozmowa jest już za długa. Zacznij nową.", "This conversation is too long now. Start a new one."));
const emptyAnswer = ({ messageId, agentId, id }: RunRecord, asked?: string): HubMessage => ({ id: messageId!, role: "assistant", metadata: { agentId, runId: id, ...(asked && { asked }) }, parts: [] });
/** An answer that ended without waiting leaves no card to decide on: the conversation goes on, and a late confirmation would send an old order. */
const withoutCards = ({ status, language }: RunRecord, message: HubMessage): HubMessage => (status === "waiting" ? message : {
  ...message,
  parts: message.parts.map((part) => {
    if (!("state" in part) || part.state !== "approval-requested" || part.approval.isAutomatic) return part;
    const { approval: _, ...call } = part;
    const words = inLanguage(language ?? "pl", () => say("ta karta jest już nieaktywna, bo odpowiedź nie została dokończona, i nic nie zostało wysłane.", "this card is no longer active, because the answer was not finished, and nothing was sent."));
    return { ...call, state: "output-error", errorText: JSON.stringify({ code: "card_expired", message: words }) } as unknown as typeof part;
  }),
});
const IS_ACTIVE = `status IN (${ACTIVE.map((s) => `'${s}'`).join(", ")})`;

const RUN = "SELECT record, mark, status, review FROM runs";
type Row = { record: RunRecord; mark: RunRecord["mark"] | null; status: RunStatus; review: Review | null };
const recordOf = ({ record, mark, status, review }: Row): RunRecord => ({ ...record, status, mark: mark ?? undefined, ...(review && { review }) });

/** The statements that a transaction and a single question share. */
const on = (db: Queries) => ({
  ownerOf: async (conversationId: string) => (await db.one<{ owner: string | null }>("SELECT owner FROM conversations WHERE id = $1", [conversationId]))?.owner ?? null,
  message: async (conversationId: string, id: string) => (await db.one<{ content: HubMessage }>("SELECT content FROM messages WHERE conversation_id = $1 AND id = $2", [conversationId, id]))?.content ?? null,
  async conversation(id: string): Promise<{ owner: string | null; messages: HubMessage[] } | null> {
    const found = await db.one<{ owner: string | null }>("SELECT owner FROM conversations WHERE id = $1", [id]);
    if (!found) return null;
    return { ...found, messages: (await db.all<{ content: HubMessage }>("SELECT content FROM messages WHERE conversation_id = $1 ORDER BY turn, slot", [id])).map((row) => row.content) };
  },
  active: async (conversationId?: string) => (await db.all<Row>(`${RUN} WHERE ${IS_ACTIVE} AND ($1::text IS NULL OR conversation_id = $1) ORDER BY place, seq`, [conversationId ?? null])).map(recordOf),
  saveMessage: (conversationId: string, message: HubMessage) => db.run("UPDATE messages SET content = $1 WHERE conversation_id = $2 AND id = $3", [json(message), conversationId, message.id]),
  async saveRun(run: RunRecord): Promise<void> {
    await db.run("UPDATE runs SET agent_id = $1, status = $2, record = $3 WHERE id = $4", [run.agentId, run.status, json(run), run.id]);
    await this.join(run.conversationId, run.agentId);
  },
  async join(conversationId: string, agentId: RunRecord["agentId"]): Promise<void> {
    if (agentId !== "hub") await db.run("UPDATE conversations SET agents = array_append(agents, $2) WHERE id = $1 AND NOT $2 = ANY(agents)", [conversationId, agentId]);
  },
  insertMessage: (conversationId: string, message: HubMessage, turn: number, slot: number) => db.run("INSERT INTO messages VALUES ($1, $2, $3, $4, $5)", [conversationId, message.id, turn, slot, json(message)]),
  async insertRun(run: RunRecord): Promise<void> {
    await db.run("INSERT INTO runs (id, conversation_id, agent_id, started_at, record, status, place) SELECT $1, conversation_id, $2, $3, $4, $5, turn * 100 + slot FROM messages WHERE conversation_id = $6 AND id = $7",
      [run.id, run.agentId, run.startedAt, json(run), run.status, run.conversationId, run.messageId]);
    await this.join(run.conversationId, run.agentId);
  },
  async nextTurn(conversationId: string): Promise<number> {
    const { turn, count } = (await db.one<{ turn: number; count: number }>("SELECT COALESCE(MAX(turn), -1) + 1 AS turn, COUNT(*) AS count FROM messages WHERE conversation_id = $1", [conversationId]))!;
    if (count >= MAX_MESSAGES) throw tooLong();
    return turn;
  },
  touch: (id: string) => db.run("UPDATE conversations SET updated_at = $1 WHERE id = $2", [new Date().toISOString(), id]),
  /** True while this agent works for the same conversation, or an earlier message may still turn out to be for it. */
  blocked: async (id: string) => !!(await db.one(`SELECT 1 FROM runs AS me JOIN runs AS other ON other.conversation_id = me.conversation_id AND other.id <> me.id
    WHERE me.id = $1 AND ((other.agent_id = me.agent_id AND other.status = 'running')
      OR (other.place < me.place AND other.${IS_ACTIVE} AND (other.agent_id = me.agent_id OR other.record ->> 'route' IS NULL))) LIMIT 1`, [id])),
});

export class HubStore {
  readonly skills: SkillStore;
  readonly artifacts: ArtifactStore;
  readonly monitoring: MonitoringStore;
  readonly later: LaterStore;

  constructor(private readonly db: Database) {
    this.skills = new SkillStore(db);
    this.artifacts = new ArtifactStore(db);
    this.monitoring = new MonitoringStore(db);
    this.later = new LaterStore(db);
  }

  /** Changes of one conversation go one after another, also from the pages and the worker at once. Other conversations do not wait. */
  private changing<T>(conversationId: string, work: (db: Queries, does: ReturnType<typeof on>) => Promise<T>): Promise<T> {
    return this.db.together((db) => work(db, on(db)), { lock: `conversation:${conversationId}` });
  }

  /** A person's new tasks are counted one after another, or many sent at once would all fit under the limit. */
  private adding(conversationId: string, owner: string, work: (db: Queries, does: ReturnType<typeof on>) => Promise<void>): Promise<void> {
    return this.db.together(async (db) => {
      const { open } = (await db.one<{ open: number }>(`SELECT COUNT(*) AS open FROM runs WHERE ${IS_ACTIVE} AND conversation_id IN (SELECT id FROM conversations WHERE owner = $1)`, [owner]))!;
      if (open >= MAX_OPEN) throw new Conflict(say(`Masz już ${MAX_OPEN} zadań w toku. Poczekaj, aż któreś się skończy, albo zatrzymaj je.`, `You already have ${MAX_OPEN} tasks in progress. Wait for one to end, or stop it.`));
      return work(db, on(db));
    }, { lock: [`conversation:${conversationId}`, `owner:${owner}`] });
  }

  ownerOf(conversationId: string): Promise<string | null> {
    return on(this.db).ownerOf(conversationId);
  }

  /** A stranger's conversation looks like one that does not exist. */
  async mustOwn(conversationId: string, person: string): Promise<void> {
    if ((await this.ownerOf(conversationId)) !== person) throw new NotFound(noConversation());
  }

  /** Gives an account what its owner made as a guest. What was here before there were accounts goes to the first admin. */
  async adopt({ id, role, guests }: Pick<Identity, "id" | "role" | "guests">): Promise<void> {
    guests = guests.filter((guest) => guest !== id);
    if (!guests.length && role !== "admin") return;
    const from = `(owner = ANY($1) OR ($2 AND owner IS NULL))`;
    const values = [guests, role === "admin"];
    // Asked at every request, so it only looks when nothing is left to hand over.
    const found = await this.db.one<{ conversations: boolean; skills: boolean; artifacts: boolean; later: boolean }>(`SELECT EXISTS (SELECT 1 FROM conversations WHERE ${from}) AS conversations, EXISTS (SELECT 1 FROM skills WHERE ${from}) AS skills, EXISTS (SELECT 1 FROM artifacts WHERE owner = ANY($1)) AS artifacts, EXISTS (SELECT 1 FROM put_off WHERE owner = ANY($1)) AS later`, values);
    for (const table of ["conversations", "skills"] as const) if (found![table]) await this.db.run(`UPDATE ${table} SET owner = $3 WHERE ${from}`, [...values, id]);
    if (found!.later) await this.db.together((db) => this.later.adopt(id, guests, db), { lock: `put_off:${id}` });
    if (found!.artifacts) await this.db.together(async (db) => {
      const joined = await this.artifacts.adopt(id, guests, db);
      if (joined.length) await this.pointTo(db, id, joined);
    }, { lock: `artifacts:${id}` });
  }

  /** The answers of an account that show a version of an Artifact get its present address. */
  private async pointTo(db: Queries, owner: string, joined: Joined[]): Promise<void> {
    const now = (at: Joined[number]["from"]) => joined.reduce((place, versions) => versions.find(({ from }) => from.id === place.id && from.version === place.version)?.to ?? place, at);
    const rows = await db.all<{ conversationId: string; content: HubMessage }>(`SELECT conversation_id AS "conversationId", content FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE owner = $1)
      AND EXISTS (SELECT 1 FROM json_array_elements(content -> 'parts') AS part WHERE part ->> 'type' = 'data-artifact' AND part -> 'data' ->> 'id' = ANY($2)) ORDER BY conversation_id, id FOR UPDATE`, [owner, [...new Set(joined.flat().map(({ from }) => from.id))]]);
    for (const { conversationId, content } of rows) {
      const parts = content.parts.map((part) => (part.type === "data-artifact" && part.data.id && part.data.version ? { ...part, data: { ...part.data, ...now({ id: part.data.id, version: part.data.version }) } } : part));
      await on(db).saveMessage(conversationId, { ...content, parts });
    }
  }

  /** Writes down the message and its task before any work starts. */
  ask(run: RunRecord, question: HubMessage, title: string, owner: string): Promise<void> {
    return this.adding(run.conversationId, owner, async (db, does) => {
      await db.run("INSERT INTO conversations (id, title, updated_at, owner) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [run.conversationId, title, run.startedAt, owner]);
      // The page makes up the id of a new conversation, so it may point to somebody else's.
      if ((await does.ownerOf(run.conversationId)) !== owner) throw new NotFound(noConversation());
      const turn = await does.nextTurn(run.conversationId);
      await does.insertMessage(run.conversationId, question, turn, 0);
      await does.insertMessage(run.conversationId, emptyAnswer(run), turn, 1);
      await does.insertRun(run);
      await does.touch(run.conversationId);
    });
  }

  /** Puts a version of an Artifact at the end of its conversation, or of a new one when that is gone, so that its agent gets it as the last card. Gives the id of the conversation. */
  async goOnFrom(artifactId: string, version: number, owner: string): Promise<string> {
    const { agentId, kind, key, name, content, conversationId, runId } = await this.artifacts.whole(artifactId, version, owner);
    const data = { kind, key, name, id: artifactId, version };
    const message = { id: generateId(), role: "assistant", metadata: { agentId, runId: runId ?? "", continued: true }, parts: [{ type: `data-${kind}`, data: content }, { type: "data-artifact", data }] } as HubMessage;
    const goesOn = conversationId && await this.changing(conversationId, async (_db, does) => {
      if ((await does.ownerOf(conversationId)) !== owner) return false;
      const messages = ((await does.conversation(conversationId))?.messages ?? []).filter((m) => m.metadata?.agentId === agentId);
      const last = lastCard(messages, agentId)?.artifact;
      if (linkTo[kind] ? openPlot(messages) === key : last?.id === artifactId && last.version === version) return true;
      await does.insertMessage(conversationId, message, await does.nextTurn(conversationId), 0);
      await does.join(conversationId, agentId);
      await does.touch(conversationId);
      return true;
    });
    if (goesOn) return conversationId;
    const fresh = generateId();
    await this.changing(fresh, async (db, does) => {
      await db.run("INSERT INTO conversations (id, title, updated_at, owner) VALUES ($1, $2, $3, $4)", [fresh, name, new Date().toISOString(), owner]);
      await does.insertMessage(fresh, message, 0, 0);
      await does.join(fresh, agentId);
    });
    return fresh;
  }

  /** Adds the tasks for the other matters of the same message, right after its first answer. */
  split(first: RunRecord, others: RunRecord[]): Promise<void> {
    return this.changing(first.conversationId, async (db, does) => {
      const at = await db.one<{ turn: number; slot: number }>("SELECT turn, slot FROM messages WHERE conversation_id = $1 AND id = $2", [first.conversationId, first.messageId]);
      if (!at) return;
      for (const [i, run] of others.entries()) {
        await does.insertMessage(run.conversationId, emptyAnswer(run, run.request), at.turn, at.slot + 1 + i);
        await does.insertRun(run);
      }
    });
  }

  /** Records the user's decision on a card. A card takes one decision, whatever number of pages or clicks send it. */
  decide(run: RunRecord, approvalId: string, approved: boolean): Promise<void> {
    return this.changing(run.conversationId, async (db, does) => {
      const message = await does.message(run.conversationId, run.messageId!);
      const part = message?.parts.find((p) => "state" in p && p.state === "approval-requested" && p.approval.id === approvalId);
      if (!message || !part || !("approval" in part)) throw new Conflict(say("Ta decyzja została już wysłana.", "This decision has already been sent."));
      const waited = await db.run("UPDATE runs SET status = 'ok' WHERE conversation_id = $1 AND status = 'waiting' AND record ->> 'messageId' = $2", [run.conversationId, message.id]);
      if (!waited) throw new Conflict(say("Ta karta nie czeka już na decyzję, bo jej odpowiedź nie została dokończona. Nic nie zostało wysłane. Napisz nową wiadomość.", "This card no longer waits for a decision, because its answer was not finished. Nothing was sent. Write a new message."));
      Object.assign(part, { state: "approval-responded", approval: { ...part.approval, approved } });
      message.metadata = { ...message.metadata!, runId: run.id };
      await does.saveMessage(run.conversationId, message);
      await does.insertRun(run);
      await does.touch(run.conversationId);
    });
  }

  /** Clears an answer, so that a new task can write it again. */
  async again(run: RunRecord): Promise<void> {
    const owner = await this.ownerOf(run.conversationId);
    if (!owner) throw new NotFound(noConversation());
    return this.adding(run.conversationId, owner, async (db, does) => {
      const busy = await db.one(`SELECT 1 FROM runs WHERE conversation_id = $1 AND record ->> 'messageId' = $2 AND (${IS_ACTIVE} OR status = 'waiting') LIMIT 1`, [run.conversationId, run.messageId]);
      if (busy) throw new Conflict(say("Ta odpowiedź jeszcze powstaje albo czeka na Twoją decyzję.", "This answer is still being written or waits for your decision."));
      const old = await does.message(run.conversationId, run.messageId!);
      const order = old && confirmedOrder(old);
      if (order === "unknown") throw new Conflict(say("Nie wiadomo, czy zamówienie z tej odpowiedzi doszło do agenta, więc nie można jej napisać od nowa. Zapytaj o nie agenta w nowej wiadomości.", "It is not known whether the order in this answer reached the agent, so it cannot be written again. Ask the agent about it in a new message."));
      if (order === "sent") throw new Conflict(say("Zamówienie z tej odpowiedzi jest już wysłane, więc nie można jej napisać od nowa. Napisz nową wiadomość.", "The order in this answer has already been sent, so it cannot be written again. Write a new message."));
      await does.saveMessage(run.conversationId, emptyAnswer(run, old?.metadata?.asked));
      await does.insertRun(run);
      await does.touch(run.conversationId);
    });
  }

  /**
   * Asks for the agent, right before its work. Two tasks of one conversation never work with the same agent at once:
   * "park" means that the task went back to the queue behind an earlier one, "card" that the agent waits for the user's decision.
   */
  enter(run: RunRecord): Promise<"go" | "park" | "card"> {
    return this.changing(run.conversationId, async (db, does) => {
      await does.saveRun({ ...run, status: "running" });
      if (await does.blocked(run.id)) {
        await db.run("UPDATE runs SET status = 'queued', parked = true WHERE id = $1", [run.id]);
        return "park";
      }
      const card = await db.one("SELECT 1 FROM runs WHERE conversation_id = $1 AND agent_id = $2 AND id <> $3 AND status = 'waiting' LIMIT 1", [run.conversationId, run.agentId, run.id]);
      return card && !run.decides ? "card" : "go";
    });
  }

  /** The tasks that may work now that something has changed in the conversation. The caller must put them in the queue. */
  release(conversationId: string): Promise<string[]> {
    return this.changing(conversationId, async (db, does) => {
      const free: string[] = [];
      for (const { id } of await db.all<{ id: string }>("SELECT id FROM runs WHERE conversation_id = $1 AND status = 'queued' AND parked ORDER BY place", [conversationId])) if (!(await does.blocked(id))) free.push(id);
      if (free.length) await db.run("UPDATE runs SET parked = false WHERE id = ANY($1)", [free]);
      return free;
    });
  }

  async parked(id: string): Promise<boolean> {
    return !!(await this.db.one<{ parked: boolean }>("SELECT parked FROM runs WHERE id = $1", [id]))?.parked;
  }

  /** True only for the first caller, so a task that the queue delivers again after a crash never runs twice. */
  async claim(id: string): Promise<boolean> {
    return (await this.db.run("UPDATE runs SET status = 'running' WHERE id = $1 AND status = 'queued' AND NOT parked", [id])) > 0;
  }

  /** Ends a task that never started. False when the worker was faster. */
  async drop(id: string): Promise<boolean> {
    return (await this.db.run("UPDATE runs SET status = 'aborted', parked = false WHERE id = $1 AND status = 'queued'", [id])) > 0;
  }

  active(conversationId?: string): Promise<RunRecord[]> {
    return on(this.db).active(conversationId);
  }

  async activeOf(owner: string): Promise<RunRecord[]> {
    return (await this.db.all<Row>(`${RUN} WHERE ${IS_ACTIVE} AND conversation_id IN (SELECT id FROM conversations WHERE owner = $1) ORDER BY place, seq`, [owner])).map(recordOf);
  }

  /** Does nothing when the user has deleted the conversation in the meantime. */
  async saveMessage(conversationId: string, message: HubMessage): Promise<void> {
    await on(this.db).saveMessage(conversationId, message);
  }

  message(conversationId: string, id: string): Promise<HubMessage | null> {
    return on(this.db).message(conversationId, id);
  }

  /** The newest ones, or the newest in which this agent answered. */
  conversations(owner: string, agent?: AgentId): Promise<ConversationRow[]> {
    return this.db.all(`SELECT id, title, updated_at AS "updatedAt", EXISTS (SELECT 1 FROM runs WHERE conversation_id = conversations.id AND ${IS_ACTIVE}) AS active, agents FROM conversations WHERE owner = $1 AND ($2::text IS NULL OR $2 = ANY(agents)) ORDER BY updated_at DESC LIMIT 100`, [owner, agent ?? null]);
  }

  async titles(ids: string[]): Promise<Map<string, string>> {
    return new Map((await this.db.all<{ id: string; title: string }>("SELECT id, title FROM conversations WHERE id = ANY($1)", [ids])).map(({ id, title }) => [id, title]));
  }

  conversation(id: string): Promise<{ owner: string | null; messages: HubMessage[] } | null> {
    return on(this.db).conversation(id);
  }

  async messages(id: string): Promise<HubMessage[] | null> {
    return (await this.conversation(id))?.messages ?? null;
  }

  deleteConversation(id: string): Promise<void> {
    return this.changing(id, async (db) => void (await db.run("DELETE FROM conversations WHERE id = $1", [id])));
  }

  async saveRun(run: RunRecord): Promise<void> {
    await on(this.db).saveRun(run);
  }

  /** Ends a task together with its answer: a page that sees the whole answer must not see the task as still at work. */
  finish(run: RunRecord, answer: HubMessage | null): Promise<void> {
    const message = answer && withoutCards(run, answer);
    return this.changing(run.conversationId, async (db, does) => {
      const owner = message && (await does.ownerOf(run.conversationId));
      if (message) await does.saveMessage(run.conversationId, owner ? await this.withArtifacts(db, owner, run, message) : message);
      await does.saveRun({ ...run, endedAt: new Date().toISOString() });
    });
  }

  /** Saves the results that the answer calls Artifacts, and writes into it which versions they are. */
  private async withArtifacts(db: Queries, owner: string, { agentId, conversationId, id: runId }: RunRecord, message: HubMessage): Promise<HubMessage> {
    const parts: HubMessage["parts"] = [];
    for (const part of message.parts) {
      const card = part.type === "data-artifact" && message.parts.findLast((p) => p.type === `data-${part.data.kind}`);
      if (part.type !== "data-artifact" || !card || !("data" in card) || agentId === "hub") parts.push(part);
      else {
        const { added: _, ...saved } = await this.artifacts.save({ owner, agentId, ...part.data, content: card.data, conversationId, runId }, db);
        parts.push({ ...part, data: { ...part.data, ...saved } });
      }
    }
    return { ...message, parts };
  }

  /** The messages and the tasks at work from the same moment. */
  talk(conversationId: string): Promise<{ messages: HubMessage[]; runs: RunRecord[] } | null> {
    return this.db.together(async (db) => {
      const does = on(db);
      const found = await does.conversation(conversationId);
      return found && { messages: found.messages, runs: await does.active(conversationId) };
    }, { readOnly: true });
  }

  async runs({ agentId, conversationId, owner, marked, wrong, period }: { agentId?: string; conversationId?: string; owner?: string; marked?: boolean; /** Only tasks that failed or were interrupted. */ wrong?: boolean; period?: { days: number; zone: string } } = {}, limit = 200): Promise<RunRecord[]> {
    const values: unknown[] = [limit];
    const is = (sql: string, value: unknown) => (value === undefined ? [] : [sql.replace("?", `$${values.push(value)}`)]);
    const where = [...is("agent_id = ?", agentId), ...is("conversation_id = ?", conversationId), ...is("conversation_id IN (SELECT id FROM conversations WHERE owner = ?)", owner), ...(marked ? ["mark IS NOT NULL"] : []), ...(wrong ? ["status IN ('error', 'interrupted')"] : []),
      ...(period ? [`started_at >= ${startOf(`$${values.push(period.days)}`, `$${values.push(period.zone)}`)}`] : [])];
    return (await this.db.all<Row>(`${RUN} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY started_at DESC, seq DESC LIMIT $1`, values)).map(recordOf);
  }

  /** The answers of a person's own conversations that sent or changed this order, from the oldest, each with the words that led to it. */
  ofOrder(order: string, owner: string): Promise<(TrailRequest & { message: HubMessage })[]> {
    return this.db.all(`SELECT asked.record ->> 'request' AS text, asked.started_at AS at, json_build_object('id', c.id, 'title', c.title) AS conversation, m.content AS message
      FROM runs r JOIN conversations c ON c.id = r.conversation_id JOIN messages m ON m.conversation_id = c.id AND m.id = r.record ->> 'messageId'
      JOIN LATERAL (SELECT record, started_at FROM runs WHERE conversation_id = c.id AND record ->> 'messageId' = m.id AND record ->> 'decides' IS DISTINCT FROM 'true' ORDER BY seq DESC LIMIT 1) AS asked ON true
      WHERE c.owner = $1 AND r.agent_id = 'northdesk' AND r.record ->> 'ref' = $2 ORDER BY r.seq`, [owner, order]);
  }

  /** The answers of this person with a card that waits for a decision. */
  waiting(owner: string): Promise<{ conversation: string; message: string; at: string }[]> {
    return this.db.all(`SELECT c.id AS conversation, r.record ->> 'messageId' AS message, r.started_at AS at
      FROM runs r JOIN conversations c ON c.id = r.conversation_id WHERE c.owner = $1 AND r.status = 'waiting' ORDER BY r.seq`, [owner]);
  }

  async run(id: string): Promise<RunRecord | null> {
    const row = await this.db.one<Row>(`${RUN} WHERE id = $1`, [id]);
    return row ? recordOf(row) : null;
  }

  /** A new mark forgets what was said about the earlier one. */
  async mark(id: string, mark: "good" | "bad" | null): Promise<boolean> {
    return (await this.db.run("UPDATE runs SET mark = $1::text, fixed = false, review = CASE WHEN mark IS NOT DISTINCT FROM $1::text THEN review END WHERE id = $2", [mark, id])) > 0;
  }

  /** Adds to the user's notes about a bad answer; an undefined value clears its field. */
  async review(id: string, change: Review): Promise<void> {
    const all = Object.fromEntries(Object.entries(change).map(([name, value]) => [name, value ?? null]));
    await this.db.run("UPDATE runs SET review = jsonb_strip_nulls(COALESCE(review, '{}') || $1::jsonb) WHERE id = $2 AND mark = 'bad'", [json(all), id]);
  }

  async fixed(id: string): Promise<boolean> {
    return (await this.db.run("UPDATE runs SET fixed = true WHERE id = $1 AND mark = 'bad'", [id])) > 0;
  }

  async toFix(): Promise<RunRecord[]> {
    return (await this.db.all<Row>(`${RUN} WHERE mark = 'bad' AND NOT fixed ORDER BY started_at DESC, seq DESC`)).map(recordOf);
  }
}

const shared = globalThis as typeof globalThis & { hubStore?: HubStore };
export const store = () => (shared.hubStore ??= new HubStore(openHubDatabase()));
