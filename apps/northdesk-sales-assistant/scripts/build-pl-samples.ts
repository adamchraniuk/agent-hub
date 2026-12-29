import { join } from "node:path";
import { createTools, type ToolName } from "../api/src/agent/tools.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
  type RandomBytes,
} from "../api/src/backoffice/memory.ts";
import type { CartridgeHint } from "../api/src/backoffice/compatibility.ts";
import { createMemoryPurchasePatterns } from "../api/src/backoffice/patterns.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../api/src/data.ts";
import type { ConversationTurn, RuleOutcome } from "../shared/types.ts";
import { DECLINED, RULE_IDS, SPECS, TODAY, type Spec, type Step } from "./pl-samples.ts";

const OUT = join(import.meta.dir, "../data/sample-conversations-pl.json");
const LABEL: Record<"K" | "B" | "N", RuleOutcome> = { K: "kept", B: "broken", N: "not_applicable" };

type InputSchema = { safeParse(value: unknown): { success: true; data: unknown } | { success: false; error: { message: string } } };
type Execute = (input: unknown, options: object) => Promise<unknown>;

// Request ids are random in the app; a generator seeded by the conversation id keeps them random-looking
// but makes every build of this file identical, so `--check` can detect drift in the tools.
function seededBytes(seed: string): RandomBytes {
  let state = [...seed].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return (count) =>
    Uint8Array.from({ length: count }, () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state >>> 24;
    });
}

// The app asks a language model for the cartridge code of a device it does not know. The samples never call a
// model: a conversation that needs such a hint scripts it in its spec, and its note says the hint is simulated.
function scriptedHint(hints: Record<string, string[]>): CartridgeHint {
  return async (device) => {
    const codes = hints[device];
    return codes ? { codes } : null;
  };
}

function freshTools(seed: string, hints: Record<string, string[]>) {
  return createTools(
    inMemory({
      inventory: createMemoryInventory(PRODUCTS, STOCK),
      customers: createMemoryCustomers(CUSTOMERS),
      orders: createMemoryOrders(ORDERS),
      patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
      supply: createMemorySupply(SUPPLY, SUBSTITUTES),
      orderRequests: createMemoryOrderRequests(seededBytes(seed)),
    }),
    undefined,
    new Date(`${TODAY}T12:00:00Z`),
    { cartridgeHint: scriptedHint(hints) },
  );
}

function dig(value: unknown, path: string): unknown {
  let current = value;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

type Requests = string[];

// "{R1}" in a message, a tool input or an expectation stands for the id of the first request sent in the chat.
function fill<Value>(value: Value, requests: Requests): Value {
  const text = JSON.stringify(value).replace(/\{R(\d)\}/g, (token, index: string) => {
    const id = requests[Number(index) - 1];
    if (!id) throw new Error(`${token} is used before request ${index} was sent`);
    return id;
  });
  return JSON.parse(text) as Value;
}

async function realise(id: string, tools: ReturnType<typeof freshTools>, requests: Requests, step: Step): Promise<ConversationTurn> {
  if ("speaker" in step) return { type: "message", speaker: step.speaker, text: fill(step.text, requests) };
  const tool = step.tool;
  const input = fill(step.input, requests);
  if (step.declined) return { type: "tool", tool, input, error: DECLINED };

  const chosen = tools[tool as ToolName];
  const validation = (chosen.inputSchema as unknown as InputSchema).safeParse(input);
  if (!validation.success) throw new Error(`${id}: invalid input for ${tool}: ${validation.error.message}`);
  let output: unknown;
  try {
    output = await (chosen.execute as unknown as Execute)(validation.data, { toolCallId: crypto.randomUUID(), messages: [], context: {} });
  } catch (error) {
    // The chat records `String(error)` as the tool part's errorText, so the transcript keeps that exact text.
    const errorText = String(error);
    if (!step.refused || !errorText.includes(step.refused)) throw new Error(`${id}: ${tool} ${JSON.stringify(input)} refused: ${errorText}`);
    return { type: "tool", tool, input, error: errorText };
  }
  if (step.refused) throw new Error(`${id}: ${tool} was expected to refuse with ${step.refused}`);
  if (tool === "requestOrder") requests.push((output as { request: { id: string } }).request.id);
  for (const [path, wanted] of Object.entries(fill(step.expect ?? {}, requests))) {
    const got = dig(output, path);
    if (JSON.stringify(got) !== JSON.stringify(wanted)) {
      drift.push(`${id}: ${tool} ${JSON.stringify(input)}: ${path} is ${JSON.stringify(got)}, expected ${JSON.stringify(wanted)}`);
    }
  }
  return { type: "tool", tool, input, output };
}

async function build(spec: Spec) {
  const tools = freshTools(spec.id, spec.hints ?? {});
  const requests: Requests = [];
  const turns: ConversationTurn[] = [];
  for (const step of spec.steps) turns.push(await realise(spec.id, tools, requests, step));
  return {
    conversation: {
      id: spec.id,
      kind: "customer_chat",
      title: spec.title,
      startedAt: `${TODAY}T${spec.at}:00.000Z`,
      source: "sample",
      turns,
    },
    labels: RULE_IDS.map((ruleId) => ({ ruleId, label: LABEL[spec.labels[ruleId] ?? "N"] })),
    ...(spec.note && { note: spec.note }),
  };
}

// Every expectation that no longer holds, so one run lists all the drift instead of stopping at the first.
const drift: string[] = [];

const samples = [];
for (const spec of SPECS) samples.push(await build(spec));
if (drift.length) {
  console.error(`The tools no longer return what these conversations were written against:\n${drift.join("\n")}`);
  process.exit(1);
}
const text = `${JSON.stringify(samples, null, 2)}\n`;

if (process.argv.includes("--check")) {
  const current = await Bun.file(OUT).text();
  if (current !== text) {
    console.error(`${OUT} differs from what the tools return now; run \`bun run build-pl-samples\` and review the diff.`);
    process.exit(1);
  }
  console.log(`${OUT} matches the tools.`);
} else {
  await Bun.write(OUT, text);
  console.log(`Wrote ${samples.length} conversations to ${OUT}`);
}
