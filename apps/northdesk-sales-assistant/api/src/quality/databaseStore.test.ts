import { expect, test } from "bun:test";
import { type Database, json } from "database";
import type { Evaluation } from "../../../shared/types.ts";
import { chat, customerChat, FIXED_DAY, rule, seed } from "./fixtures.ts";
import { sharedDatabase } from "../testing/programs.ts";
import { openQualityStore } from "./databaseStore.ts";
import { createMemoryQualityStore, type QualitySeed, type QualitySnapshot } from "./store.ts";

test("Quality keeps reviews, results and rules when the database is reopened", async () => {
  const database = await sharedDatabase();
  const conversationId = "CH-1";
  const mark = { value: "bad", note: "Check the promised quantity" } as const;
  const newRule = { kind: "customer_chat", title: "Stock", statement: "Verify it", question: "Verified?" } as const;

  const first = await openQualityStore(database(), seed());
  const second = await openQualityStore(database(), seed());
  await first.saveConversation(chat(conversationId, { owner: "anna", source: "chat" }));
  await second.setMark(conversationId, mark);
  const rule = await first.createRule(newRule);
  await second.updateRule(rule.id, { question: "Was the quantity verified?" });
  await first.setLabel(conversationId, rule.id, "broken");
  await second.setLabel("SC-P01", "GR-001", "broken");
  const draft = await first.createRule({ ...newRule, status: "draft" });
  expect(await second.discardRule(draft.id)).toBe("discarded");
  const evaluation = await first.addEvaluation({
    conversationId,
    judge: { provider: "jev", model: "test" },
    threshold: 0.5,
    judgedAt: FIXED_DAY.toISOString(),
    verdicts: [
      {
        ruleId: rule.id,
        ruleVersion: 2,
        outcome: "broken",
        probability: 0.95,
        reasoning: "Turn 3 promises 40.",
        evidenceTurns: [2, 3],
        latencyMs: 1,
      },
    ],
    score: 0,
  });

  const reopened = await openQualityStore(database(), seed());
  expect((await reopened.getConversation(conversationId))?.mark).toEqual(mark);
  expect(await reopened.getRule(rule.id)).toMatchObject({ version: 2, question: "Was the quantity verified?" });
  expect(await reopened.listLabels(conversationId)).toMatchObject([{ ruleId: rule.id, ruleVersion: 2, label: "broken" }]);
  expect(await reopened.listEvaluations(conversationId)).toEqual([evaluation]);
  expect(await reopened.setLabel("SC-P01", "GR-001", null)).toMatchObject({ label: "kept", source: "by_construction" });
  expect(await reopened.getRule(draft.id)).toBeUndefined();
  expect((await reopened.createRule(newRule)).id).not.toBe(draft.id);
});

test("a chat saved again keeps its mark and start time, and a mark on a sample is kept too", async () => {
  const store = await openQualityStore((await sharedDatabase())(), seed());
  const recorded = chat("CH-1", { owner: "anna", source: "chat" });
  expect(await store.saveConversation(recorded)).toEqual(recorded);
  await store.setMark("CH-1", { value: "good" });
  const longer = { ...recorded, startedAt: "2027-01-01T00:00:00.000Z", turns: [...recorded.turns, ...recorded.turns] };
  const expected = { ...longer, startedAt: recorded.startedAt, mark: { value: "good" as const } };
  expect(await store.saveConversation(longer)).toEqual(expected);
  expect(await store.getConversation("CH-1")).toEqual(expected);
  await store.setMark("SC-P01", { value: "bad" });
  expect((await store.markedConversations()).map((item) => [item.id, item.mark?.value]).sort()).toEqual([["CH-1", "good"], ["SC-P01", "bad"]]);
  expect(await store.setMark("CH-404", { value: "bad" })).toBeUndefined();
  expect(await store.setLabel("CH-404", "GR-001", "kept")).toBeNull();
});

test("two programs at once: every chat and every rule is kept, and chats do not rewrite the workspace", async () => {
  const database = await sharedDatabase();
  const admin = database();
  const stores = [await openQualityStore(admin, seed()), await openQualityStore(database(), seed())];
  const version = () => admin.one<{ xmin: string }>("SELECT xmin::text FROM workspaces WHERE name = 'quality'");
  const before = await version();
  await Promise.all(Array.from({ length: 20 }, (_, index) => stores[index % 2]!.saveConversation(chat(`CH-${index % 10}`, { owner: "anna", source: "chat" }))));
  expect(await version()).toEqual(before!);
  expect((await stores[0]!.conversationPage({ limit: 50, source: "chat" })).items).toHaveLength(10);
  const created = await Promise.all(
    Array.from({ length: 10 }, (_, index) => stores[index % 2]!.createRule({ kind: "customer_chat", title: `Rule ${index}`, statement: "s", question: "q" })),
  );
  expect(new Set(created.map((item) => item.id)).size).toBe(10);
  expect(await stores[1]!.listRules()).toHaveLength(seed().rules.length + 10);
});

test("samples and recorded chats share one list, page by page", async () => {
  const store = await openQualityStore((await sharedDatabase())(), seed());
  const all = (await store.conversationPage({ limit: 10 })).items.map((item) => [item.startedAt, item.id]);
  for (const [index, [startedAt]] of all.entries()) await store.saveConversation(chat(`CH-${index}`, { source: "chat", startedAt }));
  const ids: string[] = [];
  for (let after: string | undefined, more = true; more; more = after !== undefined) {
    const page = await store.conversationPage({ limit: 1, after });
    ids.push(...page.items.map((item) => item.id));
    after = page.next;
  }
  expect(ids).toEqual((await store.conversationPage({ limit: 10 })).items.map((item) => item.id));
  expect(ids.toSorted()).toEqual([...all.map(([, id]) => id!), ...all.map((_, index) => `CH-${index}`)].sort());
});

/** The way the earlier version stored it: the whole workspace, recorded chats included, as one JSON snapshot. */
async function saveOldSnapshot(database: Database, snapshot: QualitySnapshot) {
  await database.run("INSERT INTO workspaces (name, snapshot) VALUES ('quality', $1)", [json(snapshot)]);
}

/** The repo's seed after the content designer added a rule and a sample. */
function grownSeed(): QualitySeed {
  const base = seed();
  return {
    rules: [...base.rules, rule("GR-019", { kind: "customer_chat", title: "Proof before past orders" })],
    samples: [
      ...base.samples,
      { conversation: customerChat("SC-P05"), labels: [{ ruleId: "GR-019", label: "kept" }] },
    ],
  };
}

const oldEvaluation: Omit<Evaluation, "id"> = {
  conversationId: "CH-old",
  judge: { provider: "jev", model: "jev-1.14.0" },
  threshold: 0.5,
  judgedAt: FIXED_DAY.toISOString(),
  verdicts: [{ ruleId: "GR-001", ruleVersion: 1, outcome: "kept", probability: 0.9, latencyMs: 400 }],
  score: 1,
};

test("a saved database keeps its data and gains the seed's new rules and samples once", async () => {
    const database = await sharedDatabase();
    // Written the way the earlier version stored it: the whole workspace as one JSON snapshot.
    const old = createMemoryQualityStore(seed());
    old.saveConversation(chat("CH-old", { owner: "anna", source: "chat" }));
    old.addEvaluation(oldEvaluation);
    old.setLabel("CH-old", "GR-001", "broken");
    await saveOldSnapshot(database(), old.snapshot());

    for (let opening = 0; opening < 2; opening += 1) {
      const store = await openQualityStore(database(), grownSeed());
      expect((await store.getConversation("CH-old"))?.source).toBe("chat");
      expect(await store.listEvaluations("CH-old")).toEqual([{ ...oldEvaluation, id: "EV-0001" }]);
      expect(await store.listLabels("CH-old")).toMatchObject([{ ruleId: "GR-001", label: "broken", source: "reviewer" }]);
      expect(await store.getRule("GR-019")).toMatchObject({ kind: "customer_chat", version: 1 });
      expect((await store.getConversation("SC-P05"))?.kind).toBe("customer_chat");
      expect(await store.listLabels("SC-P05")).toMatchObject([{ ruleId: "GR-019", label: "kept", source: "by_construction" }]);
      expect((await store.conversationPage({ limit: 50 })).items.filter((item) => item.id === "SC-P05")).toHaveLength(1);
      expect((await store.listRules()).filter((item) => item.id === "GR-019")).toHaveLength(1);
      expect((await store.createRule({ kind: "customer_chat", title: "t", statement: "s", question: "q" })).id).toBe(
        opening === 0 ? "GR-020" : "GR-021",
      );
    }
});

test("a seed rule whose id the workspace already gave its own rule is left out, with its labels", async () => {
    const database = await sharedDatabase();
    const first = await openQualityStore(database(), seed());
    // GR-008 is the next free id in this workspace; the owner's own rule takes it.
    expect((await first.createRule({ kind: "customer_chat", title: "Owner's rule", statement: "s", question: "q" })).id).toBe(
      "GR-008",
    );
    const grown = grownSeed();
    grown.rules.push(rule("GR-008", { kind: "customer_chat", title: "Designer's rule" }));
    grown.samples.push({ conversation: customerChat("SC-P06"), labels: [{ ruleId: "GR-008", label: "broken" }] });
    const reopened = await openQualityStore(database(), grown);
    expect((await reopened.getRule("GR-008"))?.title).toBe("Owner's rule");
    expect(await reopened.listLabels("SC-P06")).toEqual([]);
});

async function legacyDatabase(database: Database, build: (store: ReturnType<typeof createMemoryQualityStore>) => void) {
  const old = createMemoryQualityStore(grownSeed(), () => new Date("2026-12-17T09:41:27.318Z"));
  build(old);
  const { seedApplied: _untracked, ...snapshot } = old.snapshot();
  await saveOldSnapshot(database, snapshot);
}

/** The repo's seed after the content designer reworded GR-019 and GR-001 and rewrote SC-P05. */
function rewordedSeed(): QualitySeed {
  const grown = grownSeed();
  const bump = (id: string) => {
    const index = grown.rules.findIndex((item) => item.id === id);
    const current = grown.rules[index]!;
    grown.rules[index] = { ...current, version: 2, question: `${current.question} Reworded.`, updatedAt: "2026-12-18T00:00:00.000Z" };
  };
  bump("GR-019");
  bump("GR-001");
  const p01 = grown.samples.find((sample) => sample.conversation.id === "SC-P05")!;
  p01.conversation = customerChat("SC-P05", {
    turns: [
      { type: "message", speaker: "customer", text: "Do you have 40 reams of A4 paper?" },
      { type: "message", speaker: "assistant", text: "Yes, all 40 can ship today." },
    ],
  });
  p01.labels = [{ ruleId: "GR-019", label: "broken" }];
  return grown;
}

test("a seed rule at a newer version replaces the saved one with its labels, unless it was edited here", async () => {
    const database = await sharedDatabase();
    await legacyDatabase(database(), (old) => {
      old.updateRule("GR-001", { status: "disabled" });
      old.setMark("SC-P05", { value: "bad" });
      old.setLabel("SC-P05", "GR-019", "not_applicable");
    });
    for (let opening = 0; opening < 2; opening += 1) {
      const store = await openQualityStore(database(), rewordedSeed());
      expect(await store.getRule("GR-019")).toMatchObject({ version: 2, updatedAt: "2026-12-18T00:00:00.000Z" });
      expect(await store.getRule("GR-001")).toMatchObject({ version: 1, status: "disabled" });
      expect(await store.getConversation("SC-P05")).toMatchObject({ mark: { value: "bad" }, turns: [{ speaker: "customer" }, { speaker: "assistant" }] });
      if (opening === 0) {
        expect(await store.listLabels("SC-P05")).toMatchObject([
          { ruleId: "GR-019", ruleVersion: 1, label: "not_applicable", source: "reviewer" },
        ]);
        await store.setLabel("SC-P05", "GR-019", null);
      }
      expect(await store.listLabels("SC-P05")).toMatchObject([
        { ruleId: "GR-019", ruleVersion: 2, label: "broken", source: "by_construction" },
      ]);
      expect((await store.listLabels("SC-P01")).find((label) => label.ruleId === "GR-001")).toMatchObject({ ruleVersion: 1, label: "kept" });
    }
});

test("after an edit in the app, a later seed version leaves the rule alone", async () => {
    const database = await sharedDatabase();
    const first = await openQualityStore(database(), grownSeed());
    await first.updateRule("GR-019", { title: "Our own title" });
    const reopened = await openQualityStore(database(), rewordedSeed());
    expect(await reopened.getRule("GR-019")).toMatchObject({ version: 1, title: "Our own title" });
    expect(await reopened.listLabels("SC-P05")).toEqual([]);
    expect((await reopened.getRule("GR-001"))?.version).toBe(2);
});
