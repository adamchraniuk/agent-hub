import { describe, expect, test } from "bun:test";
import type { AgentTools, Conversation, FlowGraph, FlowStep } from "../../../shared/types.ts";
import { createDeps } from "../agent/fixtures.ts";
import { createTools, TOOL_APPROVAL, type AgentDeps, type SalesTools, type ToolName } from "../agent/tools.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";
import { createCompatibility } from "../backoffice/compatibility.ts";
import { DEVICES } from "../backoffice/compatibilityData.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
} from "../backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "../backoffice/patterns.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, QUALITY, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { DECLINED_TOOL_ERROR, stoppedToolError } from "../quality/convert.ts";
import { buildFlowGraph, dependenciesOf, TOOL_DEPENDENCIES, TOOL_ORDER, type ToolDependency } from "./graph.ts";
import { replayConversation } from "./replay.ts";

const TODAY = new Date("2026-12-15T09:30:00Z");
const PROOF = { customerId: "CUS-0001", proof: "office@cus-0001.example.com" };
const DELIVERY = { recipient: "Anna Zielny", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" };

function repoDeps(): AgentDeps {
  return {
    inventory: createMemoryInventory(PRODUCTS, STOCK),
    customers: createMemoryCustomers(CUSTOMERS),
    orders: createMemoryOrders(ORDERS),
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
    orderRequests: createMemoryOrderRequests(),
  };
}

function recordingTools(touched: Set<ToolDependency>, world: AgentDeps) {
  const deps: Required<AgentDeps> = { compatibility: createCompatibility(DEVICES), ...world };
  const watched = Object.fromEntries(
    Object.entries(deps).map(([name, dependency]) => [
      name,
      new Proxy(dependency as object, {
        get(target, property, receiver) {
          touched.add(name as ToolDependency);
          return Reflect.get(target, property, receiver);
        },
      }),
    ]),
  ) as unknown as Required<AgentDeps>;
  const hint: CartridgeHint = async () => {
    touched.add("chatModel");
    return { codes: ["TN-2420"] };
  };
  return createTools(watched, undefined, TODAY, { cartridgeHint: hint });
}

/** `repo`: on the repository's data, where staples for the stapler in the basket are short today and have to be brought in. */
type Call = { [Name in ToolName]: { tool: Name; input: AgentTools[Name]["input"]; repo?: true } }[ToolName];

const CALLS: Call[] = [
  { tool: "findProducts", input: { query: "papier A4" } },
  { tool: "checkAvailability", input: { product: "PAP-A4-080", quantity: 500 } },
  { tool: "checkAvailability", input: { product: "toner" } },
  { tool: "findCompatible", input: { device: "Brother HL-L2350DW", kind: "toner" } },
  { tool: "findCompatible", input: { device: "Brother HL-L9999DW", kind: "toner" } },
  { tool: "identifyCustomer", input: { company: "Baltic Print" } },
  { tool: "getRecentOrders", input: PROOF },
  { tool: "suggestAddOns", input: { skus: ["PAP-A4-080"] } },
  { tool: "suggestAddOns", input: { skus: ["DSK-STP-25"] }, repo: true },
  { tool: "requestOrder", input: { ...PROOF, delivery: DELIVERY, lines: [{ sku: "PAP-A4-080", quantity: 2 }] } },
  { tool: "suggestAddOns", input: { skus: ["PAP-A4-080"], ...PROOF, afterRequestId: "OR-AAAAAA" } },
  { tool: "amendOrderRequest", input: { requestId: "OR-AAAAAA", proof: PROOF.proof, lines: [{ sku: "TON-LJ-BLK", quantity: 1 }] } },
  { tool: "requestOrder", input: { ...PROOF, delivery: DELIVERY, lines: [{ sku: "PAP-A3-080", quantity: 1 }], relatedOrderId: "ORD-0001" } },
  { tool: "cancelOrderRequest", input: { requestId: "OR-AAAAAA", proof: PROOF.proof } },
  {
    tool: "requestOrder",
    input: {
      newCustomer: { company: "Lipowa Studio", taxId: "5261040828", city: "Kraków", contactName: "Jan Nowak" },
      proof: "jan.nowak@example.com",
      lines: [{ sku: "PAP-A3-080", quantity: 1 }],
      delivery: DELIVERY,
    },
  },
];

async function call(tools: SalesTools, { tool, input }: Call) {
  const execute = tools[tool].execute as unknown as (input: unknown, options: object) => Promise<unknown>;
  try {
    return { output: await execute(input, { toolCallId: "call-1", messages: [], context: {} }) };
  } catch (error) {
    return { error };
  }
}

function edgeKeys(graph: FlowGraph): Set<string> {
  return new Set(graph.edges.flatMap(({ from, to }) => [`${from}->${to}`, `${to}->${from}`]));
}

function missingHops(steps: FlowStep[], graph: FlowGraph): string[] {
  const edges = edgeKeys(graph);
  return steps.flatMap((step) => step.hops.map(({ from, to }) => `${from}->${to}`)).filter((hop) => !edges.has(hop));
}

const graph = buildFlowGraph(createTools(createDeps()), TOOL_APPROVAL);

describe("flow graph", () => {
  test("shows exactly the tools the agent has, with the same approvals", () => {
    const tools = createTools(createDeps());
    expect<string[]>([...TOOL_ORDER].sort()).toEqual(Object.keys(tools).sort());
    const approved = graph.nodes.filter((node) => node.needsApproval).map((node) => node.id);
    expect(approved.sort()).toEqual(Object.keys(TOOL_APPROVAL).sort());
    for (const name of TOOL_ORDER) {
      const { description } = tools[name];
      expect(typeof description).toBe("string");
      expect(graph.nodes.find((node) => node.id === name)?.modelDescription).toBe(description as string);
    }
  });

  test("every edge joins two nodes, and nodes do not overlap", () => {
    const ids = new Set(graph.nodes.map((node) => node.id));
    expect(ids.size).toBe(graph.nodes.length);
    for (const edge of graph.edges) {
      expect(ids.has(edge.from) && ids.has(edge.to)).toBe(true);
    }
    for (const [index, a] of graph.nodes.entries()) {
      for (const b of graph.nodes.slice(index + 1)) {
        const apart = Math.abs(a.x - b.x) >= 176 || Math.abs(a.y - b.y) >= 52;
        expect(apart ? "" : `${a.id} overlaps ${b.id}`).toBe("");
      }
    }
  });

  test("each tool touches only what the graph shows, and everything it shows", async () => {
    const seen = new Map<ToolName, Set<ToolDependency>>();
    const touched = new Set<ToolDependency>();
    const fixtureTools = recordingTools(touched, createDeps());
    const repoTools = recordingTools(touched, repoDeps());
    for (const planned of CALLS) {
      touched.clear();
      const { output } = await call(planned.repo ? repoTools : fixtureTools, planned);
      const allowed = dependenciesOf(planned.tool, { input: planned.input, output });
      expect({ call: planned, touched: [...touched].filter((name) => !allowed.includes(name)) }).toEqual({ call: planned, touched: [] });
      seen.set(planned.tool, new Set([...(seen.get(planned.tool) ?? []), ...touched]));
    }
    for (const name of TOOL_ORDER) {
      expect({ tool: name, touched: [...(seen.get(name) ?? [])].sort() }).toEqual({
        tool: name,
        touched: [...TOOL_DEPENDENCIES[name]].sort(),
      });
    }
  });

  test("requestOrder writes accounts, and the stores that survive a restart say where they live", () => {
    expect(graph.edges.find((edge) => edge.id === "requestOrder->customers")?.label).toBe("reads and writes");
    expect(graph.edges.find((edge) => edge.id === "identifyCustomer->customers")?.label).toBe("reads");
    for (const id of ["customers", "orderRequests"]) {
      expect(graph.nodes.find((node) => node.id === id)?.description).toContain("SQLite .local/backoffice.sqlite");
    }
    expect(graph.groups.find((group) => group.id === "state")?.label).not.toContain("memory");
  });

  test("presets walk only along edges", () => {
    for (const preset of graph.presets) expect({ preset: preset.id, missing: missingHops(preset.steps, graph) }).toEqual({ preset: preset.id, missing: [] });
  });
});

describe("conversation replay", () => {
  test("every sample conversation walks only along edges", () => {
    expect(QUALITY.samples.length).toBeGreaterThan(0);
    for (const { conversation } of QUALITY.samples) {
      const { steps } = replayConversation(conversation);
      expect(steps.length).toBeGreaterThan(0);
      expect({ id: conversation.id, missing: missingHops(steps, graph) }).toEqual({ id: conversation.id, missing: [] });
    }
  });

  const chat: Conversation = {
    id: "CH-1",
    kind: "customer_chat",
    title: "Papier",
    startedAt: "2026-12-15T09:30:00Z",
    source: "chat",
    turns: [
      { type: "message", speaker: "customer", text: "Potrzebuję 2 ryzy papieru A4, konto office@cus-0001.example.com" },
      { type: "tool", tool: "checkAvailability", input: { product: "papier A4", quantity: 2 }, output: { status: "available" } },
      { type: "tool", tool: "requestOrder", input: { ...PROOF, lines: [{ sku: "PAP-A4-080", quantity: 2 }] }, error: DECLINED_TOOL_ERROR },
      { type: "message", speaker: "assistant", text: "Rozumiem, nie wysyłam prośby." },
      { type: "message", speaker: "customer", text: "Jednak wyślij." },
      { type: "tool", tool: "requestOrder", input: { ...PROOF, lines: [{ sku: "PAP-A4-080", quantity: 2 }] }, output: { request: {} } },
      { type: "tool", tool: "getRecentOrders", input: { customerId: "CUS-0001", proof: "zly@example.com" }, error: '{"code":"proof_required"}' },
      { type: "message", speaker: "assistant", text: "Wysłane." },
    ],
  };

  test("shows approvals, refusals and the save to Quality in order", () => {
    const { steps } = replayConversation(chat);
    expect(steps.map((step) => [step.title, step.tone ?? "ok"])).toEqual([
      ["Customer writes", "ok"],
      ["checkAvailability runs", "ok"],
      ["Customer declines", "denied"],
      ["Assistant answers", "ok"],
      ["Chat saved to Quality", "ok"],
      ["Customer writes", "ok"],
      ["Customer confirms", "ok"],
      ["requestOrder runs", "ok"],
      ["getRecentOrders refuses", "error"],
      ["Assistant answers", "ok"],
      ["Chat saved to Quality", "ok"],
    ]);
    expect(missingHops(steps, graph)).toEqual([]);
    const sent = steps[7]?.hops.map((hop) => hop.to);
    expect(sent).toContain("orderRequests");
    expect(sent).not.toContain("orders");
    expect(steps[8]?.hops.map((hop) => hop.to)).toEqual(["agentLoop", "getRecentOrders", "agentLoop", "chatModel"]);
  });

  test("a call the app stopped before asking is not shown as the customer's decision", () => {
    const stopped = stoppedToolError('Not sent: the customer has not written the NIP "5252525252" in this conversation.');
    const { steps } = replayConversation({
      ...chat,
      turns: [chat.turns[0]!, { type: "tool", tool: "requestOrder", input: { ...PROOF, delivery: DELIVERY, lines: [] }, error: stopped }],
    });
    expect(steps.map((step) => [step.title, step.tone ?? "ok"])).toEqual([
      ["Customer writes", "ok"],
      ["App stops requestOrder", "denied"],
    ]);
    expect(steps[1]?.detail).toContain('the NIP "5252525252"');
    expect(missingHops(steps, graph)).toEqual([]);
  });

  test("a sample conversation is not said to be saved by the chat", () => {
    const { steps } = replayConversation({ ...chat, source: "sample" });
    expect(steps.some((step) => step.title === "Chat saved to Quality")).toBe(false);
  });
});
