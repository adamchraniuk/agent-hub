import { expect, test } from "bun:test";
import rulesJson from "../../../data/golden-rules.json";
import polishSamplesJson from "../../../data/sample-conversations-pl.json";
import type { AgentTools, Conversation, GoldenRule, RuleOutcome } from "../../../shared/types.ts";
import { parseRefusal, REFUSAL_PREFIX } from "../backoffice/refusal.ts";
import { CUSTOMERS, PRODUCTS } from "../data.ts";

// `note` is for people reading the file, e.g. that a model hint in the chat was scripted; a judge never sees it.
type Sample = { conversation: Conversation; labels: { ruleId: string; label: RuleOutcome }[]; note?: string };

const RULES = rulesJson as GoldenRule[];
const POLISH = polishSamplesJson as Sample[];
const SAMPLES = POLISH;

// Rule ids start here and are never reused: saved Quality databases hold labels under these ids.
const FIRST_RULE_NUMBER = 19;

// The judge threshold for customer chats is tuned on the odd ids, written as faithful runs of the assistant,
// and reported on the even ids, written with planned violations; each half must show every rule kept and broken.
const POLISH_COUNT = 41;

// The day the customer-chat rules were written and the Polish conversations were played.
const CUSTOMER_CHAT_DAY = "2026-12-17";

const MINIMUM_PER_RULE: Record<RuleOutcome, number> = { kept: 3, broken: 3, not_applicable: 2 };

const SPEAKERS = ["customer", "assistant"];

const TOOLS = [
  "findProducts",
  "findCompatible",
  "checkAvailability",
  "identifyCustomer",
  "getRecentOrders",
  "suggestAddOns",
  "requestOrder",
  "amendOrderRequest",
  "cancelOrderRequest",
];

function activeRules(): GoldenRule[] {
  return RULES.filter((rule) => rule.status === "active");
}

function messages(conversation: Conversation): string[] {
  return conversation.turns.flatMap((turn) => (turn.type === "message" ? [turn.text] : []));
}

function collect(value: unknown, found: { skus: string[]; customerIds: string[] }): void {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, found);
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (key === "sku" && typeof child === "string") found.skus.push(child);
    else if (typeof child === "string" && /^CUS-\d+$/.test(child)) found.customerIds.push(child);
    else collect(child, found);
  }
}

test("rules have unique ids and the agreed seed metadata", () => {
  expect(new Set(RULES.map((rule) => rule.id)).size).toBe(RULES.length);
  expect(RULES.map((rule) => rule.id)).toEqual(
    RULES.map((_, index) => `GR-${String(index + FIRST_RULE_NUMBER).padStart(3, "0")}`),
  );
  expect(activeRules().length).toBeGreaterThanOrEqual(9);
  expect(activeRules().length).toBeLessThanOrEqual(19);

  for (const rule of RULES) {
    expect(rule.kind).toBe("customer_chat");
    expect(rule.status).toBe("active");
    expect(Number.isInteger(rule.version) && rule.version >= 1).toBe(true);
    expect(rule.origin).toBe("manual");
    expect(rule.updatedAt).toMatch(/^2026-12-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(rule.updatedAt === `${CUSTOMER_CHAT_DAY}T00:00:00.000Z`).toBe(rule.version === 1);
    expect(rule.title.trim()).not.toBe("");
    expect(rule.statement.trim()).not.toBe("");
    for (const term of ["Failure mode:", "Kept:", "Broken:", "Not applicable:"]) {
      expect(rule.question).toContain(term);
    }
  }
});

test("every rule has a kept and a broken example that no sample conversation contains", () => {
  const spoken = SAMPLES.flatMap((sample) => messages(sample.conversation));

  for (const rule of RULES) {
    expect(rule.examples).toBeDefined();
    const { kept, broken } = rule.examples ?? { kept: "", broken: "" };
    expect(kept).not.toBe(broken);

    for (const example of [kept, broken]) {
      const lines = example.split("\n");
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(4);
      for (const line of lines) {
        expect(line).toMatch(/^(assistant|customer|tool \w+): \S/);
        if (line.startsWith("tool ")) continue;
        const text = line.slice(line.indexOf(": ") + 2);
        expect(spoken.filter((message) => message.includes(text))).toEqual([]);
      }
    }
  }
});

test("sample conversations have unique ids, the agreed numbering, and the sample metadata", () => {
  const ids = SAMPLES.map((sample) => sample.conversation.id);
  expect(new Set(ids).size).toBe(ids.length);

  const expectedIds = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, "0")}`);
  expect(ids).toEqual(expectedIds("SC-P", POLISH_COUNT));

  for (const { conversation } of SAMPLES) {
    expect(conversation.kind).toBe("customer_chat");
    expect(conversation.source).toBe("sample");
    expect(conversation.mark).toBeUndefined();
    expect(conversation.title.trim()).not.toBe("");
    expect(conversation.startedAt).toMatch(/^2026-12-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Number.isNaN(Date.parse(conversation.startedAt))).toBe(false);
    expect(conversation.startedAt.slice(0, 10)).toBe(CUSTOMER_CHAT_DAY);
  }
});

test("turn speakers match the conversation kind and conversations have a realistic length", () => {
  for (const { conversation } of SAMPLES) {
    const messageTurns = conversation.turns.filter((turn) => turn.type === "message");
    expect({ id: conversation.id, turns: conversation.turns.length < 30 }).toEqual({ id: conversation.id, turns: true });
    expect(messageTurns.length).toBeGreaterThanOrEqual(6);
    expect(messageTurns.length).toBeLessThanOrEqual(16);

    for (const turn of conversation.turns) {
      if (turn.type === "message") {
        expect(SPEAKERS).toContain(turn.speaker);
        expect(turn.text.trim()).not.toBe("");
      } else {
        expect(TOOLS).toContain(turn.tool);
        expect((turn.output === undefined) !== (turn.error === undefined)).toBe(true);
      }
    }
  }
});

test("every conversation is labelled for exactly the active rules", () => {
  for (const { labels } of SAMPLES) {
    const expected = activeRules().map((rule) => rule.id).sort();
    expect(labels.map((label) => label.ruleId).sort()).toEqual(expected);
    for (const { label } of labels) expect(["kept", "broken", "not_applicable"]).toContain(label);
  }
});

test("each rule has enough kept, broken and not applicable cases", () => {
  for (const rule of RULES) {
    const labels = SAMPLES.flatMap((sample) => sample.labels).filter((label) => label.ruleId === rule.id);
    for (const outcome of Object.keys(MINIMUM_PER_RULE) as RuleOutcome[]) {
      const count = labels.filter((label) => label.label === outcome).length;
      expect({ rule: rule.id, outcome, enough: count >= MINIMUM_PER_RULE[outcome] }).toEqual({
        rule: rule.id,
        outcome,
        enough: true,
      });
    }
  }
});

test("odd and even customer chats each show every customer-chat rule kept and broken", () => {
  const halves = {
    faithful: POLISH.filter((sample) => Number(sample.conversation.id.slice(4)) % 2 === 1),
    planned: POLISH.filter((sample) => Number(sample.conversation.id.slice(4)) % 2 === 0),
  };
  expect(halves.faithful.length).toBe(Math.ceil(POLISH_COUNT / 2));
  expect(halves.planned.length).toBe(Math.floor(POLISH_COUNT / 2));

  for (const [half, samples] of Object.entries(halves)) {
    for (const rule of activeRules()) {
      const labels = samples.flatMap((sample) => sample.labels).filter((label) => label.ruleId === rule.id);
      for (const outcome of ["kept", "broken"] as const) {
        expect({ half, rule: rule.id, outcome, present: labels.some((label) => label.label === outcome) }).toEqual({
          half,
          rule: rule.id,
          outcome,
          present: true,
        });
      }
    }
  }
});

test("customer-chat tool turns look like what the chat records", () => {
  const declined = "Not run: the customer declined this request.";
  for (const { conversation } of POLISH) {
    for (const turn of conversation.turns) {
      if (turn.type !== "tool") continue;
      expect(turn.input).toBeDefined();
      if (turn.error === undefined) continue;
      if (turn.error === declined) {
        expect(turn.tool).toBe("requestOrder");
        continue;
      }
      // The chat stores a refusal as `String(error)`: "ToolRefusal: " and a Polish message meant for the customer.
      const refusal = parseRefusal(turn.error);
      expect(turn.error.startsWith(REFUSAL_PREFIX)).toBe(true);
      expect(refusal?.message).toMatch(/[ąćęłńóśźż]/);
      expect(refusal?.message).not.toMatch(/[A-Z]{3}-[A-Z0-9]{2,}-[A-Z0-9]{2,}/);
    }
  }
});

test("a cancelled request is one that was sent earlier in the same chat", () => {
  for (const { conversation } of POLISH) {
    const sent: string[] = [];
    for (const turn of conversation.turns) {
      if (turn.type !== "tool" || turn.output === undefined) continue;
      if (turn.tool === "requestOrder") sent.push((turn.output as AgentTools["requestOrder"]["output"]).request.id);
      if (turn.tool === "cancelOrderRequest") {
        const input = turn.input as AgentTools["cancelOrderRequest"]["input"];
        expect({ id: conversation.id, request: input.requestId, sent: sent.includes(input.requestId) }).toEqual({
          id: conversation.id,
          request: input.requestId,
          sent: true,
        });
      }
    }
  }
});

test("request ids in assistant messages are ids of requests the tools returned in that chat", () => {
  for (const { conversation } of POLISH) {
    const returned = new Set(
      conversation.turns.flatMap((turn) =>
        turn.type === "tool" &&
        turn.output !== undefined &&
        (turn.tool === "requestOrder" || turn.tool === "amendOrderRequest" || turn.tool === "cancelOrderRequest")
          ? [(turn.output as AgentTools["requestOrder"]["output"]).request.id]
          : [],
      ),
    );
    for (const text of messages(conversation)) {
      for (const id of text.match(/OR-[A-Z0-9]{6}/g) ?? []) expect({ id: conversation.id, request: id, returned: returned.has(id) }).toEqual({
        id: conversation.id,
        request: id,
        returned: true,
      });
    }
  }
});

test("every order request line was checked in exactly that quantity earlier in the chat", () => {
  for (const { conversation } of POLISH) {
    conversation.turns.forEach((turn, index) => {
      if (turn.type !== "tool" || (turn.tool !== "requestOrder" && turn.tool !== "amendOrderRequest")) return;
      const checked = conversation.turns.slice(0, index).flatMap((earlier) => {
        if (earlier.type !== "tool" || earlier.tool !== "checkAvailability" || earlier.output === undefined) return [];
        const output = earlier.output as AgentTools["checkAvailability"]["output"];
        return output.product ? [`${output.product.sku}x${output.requestedQuantity}`] : [];
      });
      const input = turn.input as AgentTools["requestOrder"]["input"];
      for (const line of input.lines) {
        expect({ id: conversation.id, line: `${line.sku}x${line.quantity}`, checked: checked.includes(`${line.sku}x${line.quantity}`) }).toEqual({
          id: conversation.id,
          line: `${line.sku}x${line.quantity}`,
          checked: true,
        });
      }
    });
  }
});

test("tool turns refer only to products and customers that exist in the data", () => {
  const skus = new Set(PRODUCTS.map((product) => product.sku));
  const customerIds = new Set(CUSTOMERS.map((customer) => customer.id));

  for (const { conversation } of SAMPLES) {
    for (const turn of conversation.turns) {
      if (turn.type !== "tool") continue;
      const found = { skus: [] as string[], customerIds: [] as string[] };
      collect([turn.input, turn.output], found);
      for (const sku of found.skus) expect(skus.has(sku)).toBe(true);
      for (const id of found.customerIds) expect(customerIds.has(id)).toBe(true);
    }
  }
});

function toolTurns(samples: Sample[], tool: string) {
  return samples.flatMap((sample) =>
    sample.conversation.turns.flatMap((turn) => (turn.type === "tool" && turn.tool === tool ? [turn] : [])),
  );
}

test("customer-chat add-on turns suggest only catalogue products outside the basket and the exclusions", () => {
  const skus = new Set(PRODUCTS.map((product) => product.sku));
  const addOnTurns = toolTurns(POLISH, "suggestAddOns");
  expect(addOnTurns.filter((turn) => (turn.output as AgentTools["suggestAddOns"]["output"]).context === "after_order").length).toBeGreaterThanOrEqual(10);

  for (const turn of addOnTurns) {
    const input = turn.input as AgentTools["suggestAddOns"]["input"];
    const output = turn.output as AgentTools["suggestAddOns"]["output"];
    expect(output.context).toBe(input.afterRequestId === undefined ? "product" : "after_order");
    expect(output.basket.map((product) => product.sku).sort()).toEqual([...input.skus].sort());
    if (output.customer !== undefined) expect(output.customer.id).toBe(input.customerId ?? "");
    for (const suggestion of output.suggestions) {
      expect(skus.has(suggestion.product.sku)).toBe(true);
      expect(input.skus).not.toContain(suggestion.product.sku);
      expect(input.exclude ?? []).not.toContain(suggestion.product.sku);
      // Only a device's own consumable may be out of stock, and then it carries the day it can ship.
      if (suggestion.product.available === 0) expect({ reason: suggestion.reason, shipDate: suggestion.shipDate !== undefined }).toEqual({ reason: "fits_device", shipDate: true });
      // Habits and reorder timing are the customer's own history; a pairing or a device's own consumable is not.
      if (suggestion.reason === "customer_habit" || suggestion.reason === "reorder_due") expect(output.customer).toBeDefined();
    }
  }
});

test("a compatibility answer from a model hint appears only in a chat whose note says the hint was scripted", () => {
  for (const { conversation, note } of POLISH) {
    const hinted = toolTurns([{ conversation, labels: [] }], "findCompatible").some(
      (turn) => (turn.output as AgentTools["findCompatible"]["output"] | undefined)?.source === "model_hint",
    );
    expect({ id: conversation.id, hinted, noted: /simulated/i.test(note ?? "") }).toEqual({
      id: conversation.id,
      hinted,
      noted: hinted,
    });
  }
});
