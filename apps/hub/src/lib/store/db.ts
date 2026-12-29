import { say } from "language";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Identity } from "auth-client";
import { config } from "../config";
import { ACTIVE, type HubMessage, type Review, type RunRecord, type RunStatus } from "../contract";
import { Conflict, NotFound } from "../respond";
import { SkillStore } from "./skills";

export interface ConversationRow {
  id: string;
  title: string;
  updatedAt: string;
  active: boolean;
}

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at TEXT NOT NULL, messages_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, agent_id TEXT NOT NULL, started_at TEXT NOT NULL, mark TEXT, record_json TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS runs_by_time ON runs (started_at DESC);`,
  `ALTER TABLE runs ADD COLUMN status TEXT NOT NULL DEFAULT 'ok';
   UPDATE runs SET status = json_extract(record_json, '$.status');
   CREATE INDEX runs_by_conversation ON runs (conversation_id, status);
   CREATE TABLE decisions (key TEXT PRIMARY KEY, run_id TEXT NOT NULL, conversation_id TEXT NOT NULL);`,
  `CREATE TABLE messages (conversation_id TEXT NOT NULL, id TEXT NOT NULL, turn INTEGER NOT NULL, slot INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (conversation_id, id));
   INSERT OR IGNORE INTO messages SELECT c.id, json_extract(m.value, '$.id'), m.key, 0, m.value FROM conversations c, json_each(c.messages_json) m;
   ALTER TABLE conversations DROP COLUMN messages_json;
   ALTER TABLE runs ADD COLUMN parked INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE runs ADD COLUMN place INTEGER NOT NULL DEFAULT 0;
   UPDATE runs SET record_json = json_set(record_json, '$.messageId', m.id), place = m.turn * 100 FROM messages m WHERE m.conversation_id = runs.conversation_id AND json_extract(m.json, '$.metadata.runId') = runs.id;
   UPDATE runs SET status = 'ok' WHERE status = 'waiting' AND json_extract(record_json, '$.messageId') IS NULL;
   DROP TABLE decisions;`,
  `ALTER TABLE runs ADD COLUMN review_json TEXT;
   ALTER TABLE runs ADD COLUMN fixed INTEGER NOT NULL DEFAULT 0;`,
  `CREATE TABLE skills (id TEXT PRIMARY KEY, version INTEGER NOT NULL, enabled INTEGER NOT NULL, agents_json TEXT NOT NULL);
   CREATE TABLE skill_versions (skill_id TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL, content TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (skill_id, version));`,
  `ALTER TABLE conversations ADD COLUMN owner TEXT;
   CREATE INDEX conversations_by_owner ON conversations (owner, updated_at DESC);
   ALTER TABLE skills ADD COLUMN owner TEXT;
   ALTER TABLE skills ADD COLUMN shared INTEGER NOT NULL DEFAULT 1;`,
];
const MAX_MESSAGES = 300;
const noConversation = () => say("Nie ma takiej rozmowy.", "There is no such conversation.");
const emptyAnswer = ({ messageId, agentId, id }: RunRecord, asked?: string): HubMessage => ({ id: messageId!, role: "assistant", metadata: { agentId, runId: id, ...(asked && { asked }) }, parts: [] });
const IS_ACTIVE = `status IN (${ACTIVE.map((s) => `'${s}'`).join(", ")})`;

export class HubStore {
  private readonly db: DatabaseSync;
  readonly skills: SkillStore;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(resolve(/* turbopackIgnore: true */ path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;");
    // The hub and the worker open the same file and may start at the same time.
    this.atomic(() => {
      const { user_version: done } = this.db.prepare("PRAGMA user_version").get() as { user_version: number };
      if (done >= MIGRATIONS.length) return;
      MIGRATIONS.slice(done).forEach((sql) => this.db.exec(sql));
      this.db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
    });
    this.skills = new SkillStore(this.db, (work) => this.atomic(work));
  }

  private atomic<T>(work: () => T, begin = "BEGIN IMMEDIATE"): T {
    this.db.exec(begin);
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  ownerOf(conversationId: string): string | null {
    return (this.db.prepare("SELECT owner FROM conversations WHERE id = ?").get(conversationId) as { owner: string | null } | undefined)?.owner ?? null;
  }

  /** A stranger's conversation looks like one that does not exist. */
  mustOwn(conversationId: string, person: string): void {
    if (this.ownerOf(conversationId) !== person) throw new NotFound(noConversation());
  }

  /** Gives an account what its owner made as a guest. What was here before there were accounts goes to the first admin. */
  adopt({ id, role, guests }: Pick<Identity, "id" | "role" | "guests">): void {
    const from = `owner IN (SELECT value FROM json_each(?1))${role === "admin" ? " OR owner IS NULL" : ""}`;
    for (const table of ["conversations", "skills"]) {
      if (this.db.prepare(`SELECT 1 FROM ${table} WHERE ${from} LIMIT 1`).get(JSON.stringify(guests))) this.db.prepare(`UPDATE ${table} SET owner = ?2 WHERE ${from}`).run(JSON.stringify(guests), id);
    }
  }

  private insertRun(run: RunRecord): void {
    this.db.prepare("INSERT INTO runs (id, conversation_id, agent_id, started_at, record_json, status, place) SELECT ?, conversation_id, ?, ?, ?, ?, turn * 100 + slot FROM messages WHERE conversation_id = ? AND id = ?")
      .run(run.id, run.agentId, run.startedAt, JSON.stringify(run), run.status, run.conversationId, run.messageId!);
  }
  private insertMessage(conversationId: string, message: HubMessage, turn: number, slot: number): void {
    this.db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?)").run(conversationId, message.id, turn, slot, JSON.stringify(message));
  }
  private touch(id: string): void {
    this.db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  }

  /** Writes down the message and its task before any work starts. */
  ask(run: RunRecord, question: HubMessage, title: string, owner: string): void {
    this.atomic(() => {
      this.db.prepare("INSERT OR IGNORE INTO conversations (id, title, updated_at, owner) VALUES (?, ?, ?, ?)").run(run.conversationId, title, run.startedAt, owner);
      // The page makes up the id of a new conversation, so it may point to somebody else's.
      if (this.ownerOf(run.conversationId) !== owner) throw new NotFound(noConversation());
      const { turn, count } = this.db.prepare("SELECT COALESCE(MAX(turn), -1) + 1 AS turn, COUNT(*) AS count FROM messages WHERE conversation_id = ?").get(run.conversationId) as { turn: number; count: number };
      if (count >= MAX_MESSAGES) throw new Conflict(say("Ta rozmowa jest już za długa. Zacznij nową.", "This conversation is too long now. Start a new one."));
      this.insertMessage(run.conversationId, question, turn, 0);
      this.insertMessage(run.conversationId, emptyAnswer(run), turn, 1);
      this.insertRun(run);
      this.touch(run.conversationId);
    });
  }

  /** Adds the tasks for the other matters of the same message, right after its first answer. */
  split(first: RunRecord, others: RunRecord[]): void {
    this.atomic(() => {
      const at = this.db.prepare("SELECT turn, slot FROM messages WHERE conversation_id = ? AND id = ?").get(first.conversationId, first.messageId!) as { turn: number; slot: number } | undefined;
      if (!at) return;
      others.forEach((run, i) => {
        this.insertMessage(run.conversationId, emptyAnswer(run, run.request), at.turn, at.slot + 1 + i);
        this.insertRun(run);
      });
    });
  }

  /** Records the user's decision on a card. A card takes one decision, whatever number of pages or clicks send it. */
  decide(run: RunRecord, approvalId: string, approved: boolean): void {
    this.atomic(() => {
      const message = this.message(run.conversationId, run.messageId!);
      const part = message?.parts.find((p) => "state" in p && p.state === "approval-requested" && p.approval.id === approvalId);
      if (!message || !part) throw new Conflict(say("Ta decyzja została już wysłana.", "This decision has already been sent."));
      Object.assign(part, { state: "approval-responded", approval: { id: approvalId, approved } });
      message.metadata = { ...message.metadata!, runId: run.id };
      this.saveMessage(run.conversationId, message);
      this.db.prepare("UPDATE runs SET status = 'ok' WHERE conversation_id = ? AND status = 'waiting' AND json_extract(record_json, '$.messageId') = ?").run(run.conversationId, message.id);
      this.insertRun(run);
      this.touch(run.conversationId);
    });
  }

  /** Clears an answer, so that a new task can write it again. */
  again(run: RunRecord): void {
    this.atomic(() => {
      const busy = this.db.prepare(`SELECT 1 FROM runs WHERE conversation_id = ? AND json_extract(record_json, '$.messageId') = ? AND (${IS_ACTIVE} OR status = 'waiting')`).get(run.conversationId, run.messageId!);
      if (busy) throw new Conflict(say("Ta odpowiedź jeszcze powstaje albo czeka na Twoją decyzję.", "This answer is still being written or waits for your decision."));
      this.saveMessage(run.conversationId, emptyAnswer(run, this.message(run.conversationId, run.messageId!)?.metadata?.asked));
      this.insertRun(run);
      this.touch(run.conversationId);
    });
  }

  /**
   * Asks for the agent, right before its work. Two tasks of one conversation never work with the same agent at once:
   * "park" means that the task went back to the queue behind an earlier one, "card" that the agent waits for the user's decision.
   */
  enter(run: RunRecord): "go" | "park" | "card" {
    return this.atomic(() => {
      this.saveRun({ ...run, status: "running" });
      if (this.blocked(run.id)) {
        this.db.prepare("UPDATE runs SET status = 'queued', parked = 1 WHERE id = ?").run(run.id);
        return "park";
      }
      const card = this.db.prepare("SELECT 1 FROM runs WHERE conversation_id = ? AND agent_id = ? AND id <> ? AND status = 'waiting'").get(run.conversationId, run.agentId, run.id);
      return card && !run.decides ? "card" : "go";
    });
  }

  /** True while this agent works for the same conversation, or an earlier message may still turn out to be for it. */
  private blocked(id: string): boolean {
    return !!this.db.prepare(`SELECT 1 FROM runs AS me JOIN runs AS other ON other.conversation_id = me.conversation_id AND other.id <> me.id
      WHERE me.id = ? AND ((other.agent_id = me.agent_id AND other.status = 'running')
        OR (other.place < me.place AND other.${IS_ACTIVE} AND (other.agent_id = me.agent_id OR json_extract(other.record_json, '$.route') IS NULL)))`).get(id);
  }

  /** The tasks that may work now that something has changed in the conversation. The caller must put them in the queue. */
  release(conversationId: string): string[] {
    return this.atomic(() => {
      const parked = this.db.prepare("SELECT id FROM runs WHERE conversation_id = ? AND status = 'queued' AND parked = 1 ORDER BY place").all(conversationId) as { id: string }[];
      const free = parked.map(({ id }) => id).filter((id) => !this.blocked(id));
      for (const id of free) this.db.prepare("UPDATE runs SET parked = 0 WHERE id = ?").run(id);
      return free;
    });
  }

  parked(id: string): boolean {
    return !!(this.db.prepare("SELECT parked FROM runs WHERE id = ?").get(id) as { parked: number } | undefined)?.parked;
  }

  /** True only for the first caller, so a task that the queue delivers again after a crash never runs twice. */
  claim(id: string): boolean {
    return Number(this.db.prepare("UPDATE runs SET status = 'running' WHERE id = ? AND status = 'queued' AND parked = 0").run(id).changes) > 0;
  }

  /** Ends a task that never started. False when the worker was faster. */
  drop(id: string): boolean {
    return Number(this.db.prepare("UPDATE runs SET status = 'aborted', parked = 0 WHERE id = ? AND status = 'queued'").run(id).changes) > 0;
  }

  active(conversationId?: string): RunRecord[] {
    return this.db.prepare(`SELECT record_json AS json, mark, status, review_json AS review FROM runs WHERE ${IS_ACTIVE} AND (?1 IS NULL OR conversation_id = ?1) ORDER BY place, rowid`).all(conversationId ?? null).map(HubStore.record);
  }

  activeOf(owner: string): RunRecord[] {
    return this.db.prepare(`SELECT record_json AS json, mark, status, review_json AS review FROM runs WHERE ${IS_ACTIVE} AND conversation_id IN (SELECT id FROM conversations WHERE owner = ?) ORDER BY place, rowid`).all(owner).map(HubStore.record);
  }

  /** Does nothing when the user has deleted the conversation in the meantime. */
  saveMessage(conversationId: string, message: HubMessage): void {
    this.db.prepare("UPDATE messages SET json = ? WHERE conversation_id = ? AND id = ?").run(JSON.stringify(message), conversationId, message.id);
  }

  message(conversationId: string, id: string): HubMessage | null {
    const row = this.db.prepare("SELECT json FROM messages WHERE conversation_id = ? AND id = ?").get(conversationId, id) as { json: string } | undefined;
    return row ? (JSON.parse(row.json) as HubMessage) : null;
  }

  conversations(owner: string): ConversationRow[] {
    return this.db.prepare(`SELECT id, title, updated_at AS updatedAt, EXISTS (SELECT 1 FROM runs WHERE conversation_id = conversations.id AND ${IS_ACTIVE}) AS active FROM conversations WHERE owner = ? ORDER BY updated_at DESC LIMIT 100`)
      .all(owner).map((row) => ({ ...(row as unknown as ConversationRow), active: !!row.active }));
  }

  titles(): Map<string, string> {
    return new Map((this.db.prepare("SELECT id, title FROM conversations").all() as { id: string; title: string }[]).map(({ id, title }) => [id, title]));
  }

  messages(id: string): HubMessage[] | null {
    if (!this.db.prepare("SELECT 1 FROM conversations WHERE id = ?").get(id)) return null;
    return (this.db.prepare("SELECT json FROM messages WHERE conversation_id = ? ORDER BY turn, slot").all(id) as { json: string }[]).map((row) => JSON.parse(row.json) as HubMessage);
  }

  deleteConversation(id: string): void {
    this.atomic(() => {
      for (const table of ["runs", "messages"]) this.db.prepare(`DELETE FROM ${table} WHERE conversation_id = ?`).run(id);
      this.db.prepare("DELETE FROM conversations WHERE id = ?").run(id);
    });
  }

  saveRun(run: RunRecord): void {
    this.db.prepare("UPDATE runs SET agent_id = ?, status = ?, record_json = ? WHERE id = ?").run(run.agentId, run.status, JSON.stringify(run), run.id);
  }

  /** Ends a task together with its answer: a page that sees the whole answer must not see the task as still at work. */
  finish(run: RunRecord, message: HubMessage | null): void {
    this.atomic(() => {
      if (message) this.saveMessage(run.conversationId, message);
      this.saveRun(run);
    });
  }

  /** The messages and the tasks at work from the same moment. */
  talk(conversationId: string): { messages: HubMessage[]; runs: RunRecord[] } | null {
    return this.atomic(() => {
      const messages = this.messages(conversationId);
      return messages && { messages, runs: this.active(conversationId) };
    }, "BEGIN");
  }

  private static record(row: unknown): RunRecord {
    const { json, mark, status, review } = row as { json: string; mark: RunRecord["mark"] | null; status: RunStatus; review: string | null };
    return { ...(JSON.parse(json) as RunRecord), status, mark: mark ?? undefined, ...(review && { review: JSON.parse(review) as Review }) };
  }

  runs(filter: { agentId?: string; conversationId?: string; owner?: string } = {}, limit = 200): RunRecord[] {
    return this.db.prepare(`SELECT record_json AS json, mark, status, review_json AS review FROM runs WHERE (?1 IS NULL OR agent_id = ?1) AND (?2 IS NULL OR conversation_id = ?2) AND (?4 IS NULL OR conversation_id IN (SELECT id FROM conversations WHERE owner = ?4)) ORDER BY started_at DESC, rowid DESC LIMIT ?3`)
      .all(filter.agentId ?? null, filter.conversationId ?? null, limit, filter.owner ?? null).map(HubStore.record);
  }

  run(id: string): RunRecord | null {
    const row = this.db.prepare("SELECT record_json AS json, mark, status, review_json AS review FROM runs WHERE id = ?").get(id);
    return row ? HubStore.record(row) : null;
  }

  /** A new mark forgets what was said about the earlier one. */
  mark(id: string, mark: "good" | "bad" | null): boolean {
    return Number(this.db.prepare("UPDATE runs SET mark = ?1, fixed = 0, review_json = CASE WHEN mark IS ?1 THEN review_json END WHERE id = ?2").run(mark, id).changes) > 0;
  }

  /** Adds to the user's notes about a bad answer; an undefined value clears its field. */
  review(id: string, change: Review): void {
    this.atomic(() => {
      const review = { ...this.run(id)?.review, ...change };
      this.db.prepare("UPDATE runs SET review_json = ? WHERE id = ? AND mark = 'bad'").run(JSON.stringify(review), id);
    });
  }

  fixed(id: string): boolean {
    return Number(this.db.prepare("UPDATE runs SET fixed = 1 WHERE id = ? AND mark = 'bad'").run(id).changes) > 0;
  }

  toFix(): RunRecord[] {
    return this.db.prepare("SELECT record_json AS json, mark, status, review_json AS review FROM runs WHERE mark = 'bad' AND fixed = 0 ORDER BY started_at DESC, rowid DESC").all().map(HubStore.record);
  }
}

const shared = globalThis as typeof globalThis & { hubStore?: HubStore };
export const store = () => (shared.hubStore ??= new HubStore(config.db()));
