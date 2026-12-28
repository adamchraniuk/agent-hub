import type { Conversation, GoldenRule } from "../../../shared/types.ts";
import type { QualitySeed } from "./store.ts";

export const FIXED_DAY = new Date("2026-12-16T10:00:00.000Z");

export function rule(id: string, overrides: Partial<GoldenRule> = {}): GoldenRule {
  return {
    id,
    kind: "customer_chat",
    title: `Rule ${id}`,
    statement: `Statement of ${id}.`,
    question: `Question of ${id}. Kept: followed. Broken: not followed. Not applicable: never comes up.`,
    status: "active",
    version: 1,
    origin: "manual",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

export function chat(id: string, overrides: Partial<Conversation> = {}): Conversation {
  return {
    id,
    kind: "customer_chat",
    title: `Chat ${id}`,
    startedAt: "2026-12-10T09:00:00.000Z",
    source: "sample",
    turns: [
      { type: "message", speaker: "customer", text: "Do you have A4 paper?" },
      { type: "tool", tool: "findProducts", input: { query: "A4 paper" }, output: { matches: [{ sku: "PAP-A4-080", available: 40 }] } },
      { type: "message", speaker: "assistant", text: "40 reams available." },
    ],
    ...overrides,
  };
}

export function customerChat(id: string, overrides: Partial<Conversation> = {}): Conversation {
  return {
    id,
    kind: "customer_chat",
    title: `Customer chat ${id}`,
    startedAt: "2026-12-12T09:00:00.000Z",
    source: "sample",
    turns: [
      { type: "message", speaker: "customer", text: "Do you have 40 reams of A4 paper?" },
      {
        type: "tool",
        tool: "checkAvailability",
        input: { product: "A4 paper", quantity: 40 },
        output: { status: "partial", requestedQuantity: 40, availableNow: 25, missing: 15 },
      },
      { type: "message", speaker: "assistant", text: "25 reams can ship today; the other 15 later." },
    ],
    ...overrides,
  };
}

export function seed(): QualitySeed {
  return {
    rules: [
      rule("GR-001"),
      rule("GR-002", { examples: { kept: "kept excerpt", broken: "broken excerpt" } }),
      rule("GR-003", { status: "disabled" }),
      rule("GR-007", { status: "disabled" }),
    ],
    samples: [
      {
        conversation: chat("SC-P01"),
        labels: [
          { ruleId: "GR-001", label: "kept" },
          { ruleId: "GR-002", label: "broken" },
        ],
      },
      { conversation: customerChat("SC-P02", { startedAt: "2026-12-11T09:00:00.000Z" }), labels: [] },
    ],
  };
}
