import { type Database, json, type Queries } from "database";
import type { Conversation } from "../../../shared/types.ts";
import { createWorkspace } from "../core/workspace.ts";
import { createMemoryQualityStore, type QualitySeed, type QualitySnapshot, type QualityStore, type QualityWorkspace } from "./store.ts";

const bookOf = (conversations: Conversation[]) =>
  createMemoryQualityStore(undefined, undefined, { ...createMemoryQualityStore().snapshot(), conversations });

const recordedIn = async (on: Queries, sql: string, values?: unknown[]) => (await on.all<{ data: Conversation }>(sql, values)).map((row) => row.data);
const oneRecorded = (on: Queries, id: string) => recordedIn(on, "SELECT data FROM conversations WHERE id = $1", [id]);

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
    async listConversations() {
      const recorded = await recordedIn(db, "SELECT data FROM conversations ORDER BY number");
      return bookOf([...(await workspace.read((store) => store.listConversations())), ...recorded]).listConversations();
    },
    getConversation: async (id) => (await oneRecorded(db, id))[0] ?? workspace.read((store) => store.getConversation(id)),
    saveConversation: (conversation) =>
      db.together(async (on) => {
        const isNew = await on.run("INSERT INTO conversations (data) VALUES ($1) ON CONFLICT (id) DO NOTHING", [json(conversation)]);
        return (isNew ? undefined : await changeRecorded(on, conversation.id, (book) => book.saveConversation(conversation))) ?? conversation;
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
