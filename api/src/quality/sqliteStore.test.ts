import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import type { Evaluation } from "../../../shared/types.ts";
import { chat, customerChat, FIXED_DAY, rule, seed } from "./fixtures.ts";
import { createSqliteQualityStore } from "./sqliteStore.ts";
import { createMemoryQualityStore, type QualitySeed } from "./store.ts";

test("Quality keeps reviews, results and rules when the database is reopened", () => {
  const folder = mkdtempSync(join(tmpdir(), "quality-test-"));
  const path = join(folder, "quality.sqlite");
  const conversationId = "CH-1";
  const mark = { value: "bad", note: "Check the promised quantity" } as const;
  const newRule = { kind: "customer_chat", title: "Stock", statement: "Verify it", question: "Verified?" } as const;

  function recordReview() {
    const first = createSqliteQualityStore(path, seed());
    const second = createSqliteQualityStore(path, seed());
    try {
      first.saveConversation(chat(conversationId, { source: "chat" }));
      second.setMark(conversationId, mark);
      const rule = first.createRule(newRule);
      second.updateRule(rule.id, { question: "Was the quantity verified?" });
      first.setLabel(conversationId, rule.id, "broken");
      second.setLabel("SC-P01", "GR-001", "broken");
      const draft = first.createRule({ ...newRule, status: "draft" });
      expect(second.discardRule(draft.id)).toBe("discarded");
      const evaluation = first.addEvaluation({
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
      return { rule, draft, evaluation };
    } finally {
      second.close();
      first.close();
    }
  }

  try {
    const { rule, draft, evaluation } = recordReview();
    const reopened = createSqliteQualityStore(path, seed());
    try {
      expect(reopened.getConversation(conversationId)?.mark).toEqual(mark);
      expect(reopened.getRule(rule.id)).toMatchObject({ version: 2, question: "Was the quantity verified?" });
      expect(reopened.listLabels(conversationId)).toMatchObject([{ ruleId: rule.id, ruleVersion: 2, label: "broken" }]);
      expect(reopened.listEvaluations(conversationId)).toEqual([evaluation]);
      expect(reopened.setLabel("SC-P01", "GR-001", null)).toMatchObject({ label: "kept", source: "by_construction" });
      expect(reopened.getRule(draft.id)).toBeUndefined();
      expect(reopened.createRule(newRule).id).not.toBe(draft.id);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

function withDatabase(run: (path: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "quality-test-"));
  try {
    run(join(folder, "quality.sqlite"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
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

test("a saved database keeps its data and gains the seed's new rules and samples once", () => {
  withDatabase((path) => {
    // Written the way the earlier version stored it: the whole workspace as one JSON snapshot.
    const old = createMemoryQualityStore(seed());
    old.saveConversation(chat("CH-old", { source: "chat" }));
    old.addEvaluation(oldEvaluation);
    old.setLabel("CH-old", "GR-001", "broken");
    const database = new Database(path, { create: true });
    database.run("CREATE TABLE quality_state (id INTEGER PRIMARY KEY CHECK (id = 1), snapshot TEXT NOT NULL)");
    database.run("INSERT INTO quality_state (id, snapshot) VALUES (1, ?)", [JSON.stringify(old.snapshot())]);
    database.close();

    for (let opening = 0; opening < 2; opening += 1) {
      const store = createSqliteQualityStore(path, grownSeed());
      try {
        expect(store.getConversation("CH-old")?.source).toBe("chat");
        expect(store.listEvaluations("CH-old")).toEqual([{ ...oldEvaluation, id: "EV-0001" }]);
        expect(store.listLabels("CH-old")).toMatchObject([{ ruleId: "GR-001", label: "broken", source: "reviewer" }]);
        expect(store.getRule("GR-019")).toMatchObject({ kind: "customer_chat", version: 1 });
        expect(store.getConversation("SC-P05")?.kind).toBe("customer_chat");
        expect(store.listLabels("SC-P05")).toMatchObject([{ ruleId: "GR-019", label: "kept", source: "by_construction" }]);
        expect(store.listConversations().filter((item) => item.id === "SC-P05")).toHaveLength(1);
        expect(store.listRules().filter((item) => item.id === "GR-019")).toHaveLength(1);
        expect(store.createRule({ kind: "customer_chat", title: "t", statement: "s", question: "q" }).id).toBe(
          opening === 0 ? "GR-020" : "GR-021",
        );
      } finally {
        store.close();
      }
    }
  });
});

test("a seed rule whose id the workspace already gave its own rule is left out, with its labels", () => {
  withDatabase((path) => {
    const first = createSqliteQualityStore(path, seed());
    try {
      // GR-008 is the next free id in this workspace; the owner's own rule takes it.
      expect(first.createRule({ kind: "customer_chat", title: "Owner's rule", statement: "s", question: "q" }).id).toBe(
        "GR-008",
      );
    } finally {
      first.close();
    }
    const grown = grownSeed();
    grown.rules.push(rule("GR-008", { kind: "customer_chat", title: "Designer's rule" }));
    grown.samples.push({ conversation: customerChat("SC-P06"), labels: [{ ruleId: "GR-008", label: "broken" }] });
    const reopened = createSqliteQualityStore(path, grown);
    try {
      expect(reopened.getRule("GR-008")?.title).toBe("Owner's rule");
      expect(reopened.listLabels("SC-P06")).toEqual([]);
    } finally {
      reopened.close();
    }
  });
});

function legacyDatabase(path: string, build: (store: ReturnType<typeof createMemoryQualityStore>) => void) {
  const old = createMemoryQualityStore(grownSeed(), () => new Date("2026-12-17T09:41:27.318Z"));
  build(old);
  const { seedApplied: _untracked, ...snapshot } = old.snapshot();
  const database = new Database(path, { create: true });
  database.run("CREATE TABLE quality_state (id INTEGER PRIMARY KEY CHECK (id = 1), snapshot TEXT NOT NULL)");
  database.run("INSERT INTO quality_state (id, snapshot) VALUES (1, ?)", [JSON.stringify(snapshot)]);
  database.close();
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

test("a seed rule at a newer version replaces the saved one with its labels, unless it was edited here", () => {
  withDatabase((path) => {
    legacyDatabase(path, (old) => {
      old.updateRule("GR-001", { status: "disabled" });
      old.setMark("SC-P05", { value: "bad" });
      old.setLabel("SC-P05", "GR-019", "not_applicable");
    });
    for (let opening = 0; opening < 2; opening += 1) {
      const store = createSqliteQualityStore(path, rewordedSeed());
      try {
        expect(store.getRule("GR-019")).toMatchObject({ version: 2, updatedAt: "2026-12-18T00:00:00.000Z" });
        expect(store.getRule("GR-001")).toMatchObject({ version: 1, status: "disabled" });
        expect(store.getConversation("SC-P05")).toMatchObject({ mark: { value: "bad" }, turns: [{ speaker: "customer" }, { speaker: "assistant" }] });
        if (opening === 0) {
          expect(store.listLabels("SC-P05")).toMatchObject([
            { ruleId: "GR-019", ruleVersion: 1, label: "not_applicable", source: "reviewer" },
          ]);
          store.setLabel("SC-P05", "GR-019", null);
        }
        expect(store.listLabels("SC-P05")).toMatchObject([
          { ruleId: "GR-019", ruleVersion: 2, label: "broken", source: "by_construction" },
        ]);
        expect(store.listLabels("SC-P01").find((label) => label.ruleId === "GR-001")).toMatchObject({ ruleVersion: 1, label: "kept" });
      } finally {
        store.close();
      }
    }
  });
});

test("after an edit in the app, a later seed version leaves the rule alone", () => {
  withDatabase((path) => {
    const first = createSqliteQualityStore(path, grownSeed());
    try {
      first.updateRule("GR-019", { title: "Our own title" });
    } finally {
      first.close();
    }
    const reopened = createSqliteQualityStore(path, rewordedSeed());
    try {
      expect(reopened.getRule("GR-019")).toMatchObject({ version: 1, title: "Our own title" });
      expect(reopened.listLabels("SC-P05")).toEqual([]);
      expect(reopened.getRule("GR-001")?.version).toBe(2);
    } finally {
      reopened.close();
    }
  });
});
