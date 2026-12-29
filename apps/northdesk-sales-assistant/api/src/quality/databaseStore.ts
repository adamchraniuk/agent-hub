import { type Database, json, type Queries } from "database";
import type { Conversation, ConversationHead } from "../../../shared/types.ts";
import { newestFirst, placeOf } from "../core/page.ts";
import { createWorkspace } from "../core/workspace.ts";
import { byStart, type ConversationQuery, createMemoryQualityStore, type QualitySeed, type QualitySnapshot, type QualityStore, type QualityWorkspace } from "./store.ts";

const bookOf = (conversations: Conversation[]) =>
  createMemoryQualityStore(undefined, undefined, { ...createMemoryQualityStore().snapshot(), conversations });

const recordedIn = async (on: Queries, sql: string, values?: unknown[]) => (await on.all<{ data: Conversation }>(sql, values)).map((row) => row.data);
const oneRecorded = (on: Queries, id: string) => recordedIn(on, "SELECT data FROM conversations WHERE id = $1", [id]);

async function recordedHeads(on: Queries, { limit, after, source }: ConversationQuery): Promise<ConversationHead[]> {
  if (source === "sample") return [];
  const start = after === undefined ? undefined : placeOf(after);
  const rows = await on.all<ConversationHead & { mark: ConversationHead["mark"] | null }>(
    `SELECT id, kind, title, started_at AS "startedAt", source, mark, turns FROM conversations
     WHERE $1::text IS NULL OR (started_at, id COLLATE "C") < ($1, $2) ORDER BY started_at DESC, id COLLATE "C" DESC LIMIT $3`,
    [start?.at, start?.id, limit],
  );
  return rows.map(({ mark, ...head }) => ({ ...head, ...(mark && { mark }) }));
}

/**
 * Every answer in every customer's chat saves its conversation, so recorded chats have rows of their own.
 * The rest (rules, samples, labels, evaluations) changes only in the admin panel and is one snapshot.
 */
export async function openQualityStore(db: Database, seed: QualitySeed): Promise<QualityStore> {
  const workspace = createWorkspace(
    db,
    "quality",
    (saved?: QualitySnapshot) => createMemoryQualityStore(seed, undefined, saved),
    async (snapshot, on) => {
      for (const conversation of snapshot.conversations.filter(({ source }) => source !== "sample")) {
        await on.run("INSERT INTO conversations (data) VALUES ($1) ON CONFLICT (id) DO NOTHING", [json(conversation)]);
      }
      return { ...snapshot, conversations: snapshot.conversations.filter(({ source }) => source === "sample") };
    },
  );

  async function changeRecorded<Result>(on: Queries, id: string, apply: (book: QualityWorkspace) => Result): Promise<Result | undefined> {
    const found = await recordedIn(on, "SELECT data FROM conversations WHERE id = $1 FOR UPDATE", [id]);
    if (!found.length) return undefined;
    const book = bookOf(found);
    const result = apply(book);
    await on.run("UPDATE conversations SET data = $2 WHERE id = $1", [id, json(book.getConversation(id))]);
    return result;
  }

  // Writes back what the seed added to a database saved before the seed grew (see createMemoryQualityStore).
  await workspace.change(() => undefined);

  return {
    listRules: () => workspace.read((store) => store.listRules()),
    getRule: (id) => workspace.read((store) => store.getRule(id)),
    createRule: (rule) => workspace.change((store) => store.createRule(rule)),
    updateRule: (id, patch) => workspace.change((store) => store.updateRule(id, patch)),
    discardRule: (id) => workspace.change((store) => store.discardRule(id)),
    async conversationPage(query) {
      const oneMore = { ...query, limit: query.limit + 1 };
      const [samples, recorded] = await Promise.all([workspace.read((store) => store.conversationPage(oneMore)), recordedHeads(db, oneMore)]);
      return newestFirst([...samples.items, ...recorded], byStart, query);
    },
    async markedConversations() {
      const [samples, recorded] = await Promise.all([
        workspace.read((store) => store.markedConversations()),
        recordedIn(db, 'SELECT data FROM conversations WHERE mark IS NOT NULL ORDER BY started_at DESC, id COLLATE "C" DESC'),
      ]);
      return bookOf([...samples, ...recorded]).markedConversations();
    },
    getConversation: async (id) => (await oneRecorded(db, id))[0] ?? workspace.read((store) => store.getConversation(id)),
    saveConversation: (conversation, guests) =>
      db.together(async (on) => {
        const isNew = await on.run("INSERT INTO conversations (data) VALUES ($1) ON CONFLICT (id) DO NOTHING", [json(conversation)]);
        return isNew ? conversation : changeRecorded(on, conversation.id, (book) => book.saveConversation(conversation, guests));
      }),
    setMark: async (id, mark) =>
      (await db.together((on) => changeRecorded(on, id, (book) => book.setMark(id, mark)))) ?? workspace.change((store) => store.setMark(id, mark)),
    addEvaluation: (evaluation) => workspace.change((store) => store.addEvaluation(evaluation)),
    listEvaluations: (id) => workspace.read((store) => store.listEvaluations(id)),
    setLabel: (id, ruleId, label) =>
      workspace.change(async (store, on) => {
        for (const conversation of await oneRecorded(on, id)) store.saveConversation(conversation);
        return store.setLabel(id, ruleId, label);
      }),
    listLabels: (id) => workspace.read((store) => store.listLabels(id)),
  };
}
