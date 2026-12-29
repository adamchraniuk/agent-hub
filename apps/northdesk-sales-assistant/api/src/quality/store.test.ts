import { expect, test } from "bun:test";
import { chat, FIXED_DAY, seed } from "./fixtures.ts";
import { createMemoryQualityStore } from "./store.ts";

const LATER = new Date("2026-12-17T08:00:00.000Z");

function open() {
  let now = FIXED_DAY;
  const store = createMemoryQualityStore(seed(), () => now);
  return { store, at: (date: Date) => (now = date) };
}

test("a new rule is active, manual, version 1 and gets an id no other rule has", () => {
  const { store } = open();
  const created = store.createRule({ kind: "customer_chat", title: "T", statement: "S", question: "Q" });
  expect(created).toMatchObject({ id: "GR-008", status: "active", origin: "manual", version: 1 });
  expect(created.updatedAt).toBe(FIXED_DAY.toISOString());
  expect(store.listRules().map((rule) => rule.id)).toEqual(["GR-001", "GR-002", "GR-003", "GR-007", "GR-008"]);
});

test("the version rises only when the judge would read something different", () => {
  const { store, at } = open();
  at(LATER);
  const retitled = store.updateRule("GR-001", { title: "New title", status: "disabled" });
  expect(retitled).toMatchObject({ title: "New title", status: "disabled", version: 1 });
  expect(retitled?.updatedAt).toBe(LATER.toISOString());

  expect(store.updateRule("GR-001", { statement: "Statement of GR-001." })?.version).toBe(1);
  expect(store.updateRule("GR-001", { statement: "Another statement." })?.version).toBe(2);
  expect(store.updateRule("GR-001", { question: "Another question?" })?.version).toBe(3);
  expect(store.updateRule("GR-001", { examples: { kept: "k", broken: "b" } })?.version).toBe(4);
  expect(store.updateRule("GR-001", { examples: { kept: "k", broken: "b" } })?.version).toBe(4);

  const cleared = store.updateRule("GR-001", { examples: null });
  expect(cleared?.version).toBe(5);
  expect(cleared?.examples).toBeUndefined();
  expect(store.updateRule("GR-404", { title: "x" })).toBeUndefined();
});

test("only a draft can be discarded, and its id is not given to the next rule", () => {
  const { store } = open();
  const draft = store.createRule({
    kind: "customer_chat",
    title: "Draft",
    statement: "S",
    question: "Q",
    status: "draft",
    origin: "suggested",
    suggestion: { rationale: "why", conversationIds: ["SC-P01"] },
  });
  expect(store.discardRule("GR-001")).toBe("not_draft");
  expect(store.discardRule("GR-404")).toBe("not_found");
  expect(store.discardRule(draft.id)).toBe("discarded");
  expect(store.getRule(draft.id)).toBeUndefined();
  expect(store.createRule({ kind: "customer_chat", title: "T", statement: "S", question: "Q" }).id).not.toBe(draft.id);
});

test("a reviewer's label replaces the by-construction one and removing it restores that", () => {
  const { store } = open();
  expect(store.listLabels("SC-P01").map((label) => [label.ruleId, label.label, label.source])).toEqual([
    ["GR-001", "kept", "by_construction"],
    ["GR-002", "broken", "by_construction"],
  ]);

  const set = store.setLabel("SC-P01", "GR-001", "broken");
  expect(set).toMatchObject({ label: "broken", source: "reviewer", ruleVersion: 1 });
  expect(store.listLabels("SC-P01")).toHaveLength(2);
  expect(store.listLabels("SC-P01").find((label) => label.ruleId === "GR-001")?.source).toBe("reviewer");

  expect(store.setLabel("SC-P01", "GR-001", null)).toMatchObject({ label: "kept", source: "by_construction" });
});

test("a label on a recorded conversation has nothing to fall back to", () => {
  const { store } = open();
  store.saveConversation(chat("CH-1", { owner: "anna", source: "chat" }));
  expect(store.setLabel("CH-1", "GR-001", "kept")?.source).toBe("reviewer");
  expect(store.setLabel("CH-1", "GR-001", null)).toBeNull();
  expect(store.listLabels("CH-1")).toEqual([]);
  expect(store.setLabel("CH-404", "GR-001", "kept")).toBeNull();
  expect(store.setLabel("CH-1", "GR-404", "kept")).toBeNull();
});

test("a label records the rule version current when it was given", () => {
  const { store } = open();
  store.updateRule("GR-001", { question: "Reworded?" });
  expect(store.setLabel("SC-P01", "GR-001", "kept")?.ruleVersion).toBe(2);
  expect(store.setLabel("SC-P01", "GR-001", null)?.ruleVersion).toBe(1);
});

test("saving a conversation again replaces its turns and keeps its mark and start", () => {
  const { store } = open();
  store.saveConversation(chat("CH-1", { owner: "anna", source: "chat", startedAt: "2026-12-16T09:00:00.000Z" }));
  store.setMark("CH-1", { value: "bad", note: "wrong figure" });
  store.saveConversation(
    chat("CH-1", {
      owner: "anna",
      source: "chat",
      startedAt: "2026-12-16T09:05:00.000Z",
      turns: [{ type: "message", speaker: "customer", text: "Only this" }],
    }),
  );
  const saved = store.getConversation("CH-1");
  expect(saved?.turns).toHaveLength(1);
  expect(saved?.startedAt).toBe("2026-12-16T09:00:00.000Z");
  expect(saved?.mark).toEqual({ value: "bad", note: "wrong figure" });
  expect(store.setMark("CH-1", undefined)?.mark).toBeUndefined();
  expect(store.conversationPage({ limit: 10 }).items.map((conversation) => conversation.id)).toEqual(["CH-1", "SC-P02", "SC-P01"]);
});

test("what the store returns is a copy", () => {
  const { store } = open();
  const listed = store.listRules()[0];
  if (listed) listed.title = "changed outside";
  expect(store.getRule("GR-001")?.title).toBe("Rule GR-001");
});
