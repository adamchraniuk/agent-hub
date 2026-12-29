import type { AgentTools, ToolRefusal } from "../../../shared/types.ts";
import { parseRefusal } from "../backoffice/refusal.ts";
import { systemPrompt } from "../agent/prompt.ts";
import { createTools, type AgentDeps } from "../agent/tools.ts";
import {
  createMemoryCustomers,
  createMemoryInventory,
  createMemoryOrderRequests,
  createMemoryOrders,
  createMemorySupply,
  inMemory,
} from "../backoffice/memory.ts";
import { createMemoryPurchasePatterns } from "../backoffice/patterns.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import type { Names } from "./describe.ts";
import type { CartridgeHintScript, ScenarioSetup, ToolName } from "./types.ts";
import { draftOrderRequest, normalizeDelivery } from "../backoffice/orderRequests.ts";
import { toCustomerRef } from "../backoffice/identity.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";

/** The reference day of the generated data: stock counts, planned deliveries and orders are written around it. */
export const DEFAULT_TODAY = "2026-12-17";

/** Where checks send a request whose address the scenario does not name: setup requests, and those sent before an amend, a cancel or add-ons. */
export const TEST_DELIVERY = { recipient: "Biuro", street: "ul. Testowa 1", postalCode: "00-001", city: "Warszawa" } as const;

const PATTERNS = createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]);

/** Mid-morning in Poland, so the day is the same in UTC and in Warsaw. */
export function todayDate(day: string): Date {
  return new Date(`${day}T09:00:00Z`);
}

/**
 * Fresh stores per run: an order request or a recount in one run must not leak into the next. A scenario's
 * setup puts order requests in place that the customer sent in an earlier chat, before this conversation starts.
 */
function openStores(day: string, setup?: ScenarioSetup) {
  const today = todayDate(day);
  const stores = {
    inventory: createMemoryInventory(PRODUCTS, STOCK, () => today),
    customers: createMemoryCustomers(CUSTOMERS),
    orders: createMemoryOrders(ORDERS),
    patterns: PATTERNS,
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
    orderRequests: createMemoryOrderRequests(),
  };
  const context = {
    catalogue: stores.inventory.list(),
    terms: (sku: string) => stores.supply.terms(sku),
    substitutes: (sku: string) => stores.supply.substitutes(sku),
    today: day,
  };
  for (const request of setup?.requests ?? []) {
    const customer = stores.customers.get(request.customerId);
    if (!customer) throw new Error(`Scenario setup names an unknown customer ${request.customerId}`);
    const draft = draftOrderRequest(toCustomerRef(customer), request.lines, stores.inventory, context);
    const sender = { contact: { name: customer.contact.name, email: customer.contact.email }, verification: "registered_email" } as const;
    const receipt = customer.taxId.trim() ? {} : { receipt: true as const };
    const delivery = normalizeDelivery(request.delivery ?? TEST_DELIVERY);
    stores.orderRequests.add({ ...draft, ...sender, delivery, ...receipt }, new Date(`${request.sentOn ?? day}T08:00:00Z`));
  }
  return { deps: inMemory(stores) satisfies AgentDeps, setupRequestIds: stores.orderRequests.list().map((request) => request.id) };
}

export const createDeps = (day: string, setup?: ScenarioSetup): AgentDeps => openStores(day, setup).deps;

export const TOOL_NAMES = Object.keys(createTools(createDeps(DEFAULT_TODAY))) as ToolName[];

export type ToolCallResult<Name extends ToolName> =
  | { ok: true; input: AgentTools[Name]["input"]; output: AgentTools[Name]["output"] }
  /** `error` is what the chat records ("ToolRefusal: {…}" for a refusal); `message` is the readable part. */
  | { ok: false; input: unknown; error: string; message: string; refusal?: ToolRefusal };

// The tools' zod schemas and execute functions are typed by `ai` for the model loop; called directly they
// need the same narrow view scripts/tool.ts takes.
type InputSchema = { safeParse(value: unknown): { success: true; data: unknown } | { success: false; error: { issues: { message: string }[] } } };
type Execute = (input: unknown, options: object) => Promise<unknown>;

export type World = {
  day: string;
  deps: AgentDeps;
  call<Name extends ToolName>(name: Name, input: unknown): Promise<ToolCallResult<Name>>;
  /** The same day with untouched stores. */
  fresh(): World;
  /** Ids of the order requests the scenario's setup sent, in its order. */
  setupRequestIds: string[];
};

export function failure(error: unknown): { error: string; message: string; refusal?: ToolRefusal } {
  const text = error instanceof Error ? (error.name === "ToolRefusal" ? String(error) : error.message) : String(error);
  const refusal = parseRefusal(text);
  return { error: text, message: refusal?.message ?? text, ...(refusal && { refusal }) };
}

/**
 * The scenario's simulated model answer for a device the compatibility table does not know: it answers only
 * for that device (case, spaces and dashes ignored), and `codes: []` is a model that could not name one.
 */
export function scriptedHint(script: CartridgeHintScript | undefined): CartridgeHint | undefined {
  if (!script) return undefined;
  const key = (text: string) => text.toLowerCase().replace(/[\s\-_]+/g, "");
  return async (device) => (key(device).includes(key(script.device)) && script.codes.length ? { codes: [...script.codes] } : null);
}

export type WorldOptions = { hint?: CartridgeHintScript; setup?: ScenarioSetup };

/** Runs the assistant's own tools, with their input validation, against fresh stores on a fixed day. */
export function createWorld(day = DEFAULT_TODAY, options: WorldOptions = {}): World {
  const { deps, setupRequestIds } = openStores(day, options.setup);
  const tools = createTools(deps, undefined, todayDate(day), { cartridgeHint: scriptedHint(options.hint) });
  return {
    day,
    deps,
    setupRequestIds,
    fresh: () => createWorld(day, options),
    async call(name, input) {
      // AgentTools in shared/types.ts can name a tool before createTools provides it.
      const chosen = (tools as Partial<Record<ToolName, { inputSchema: unknown; execute?: unknown }>>)[name];
      if (!chosen) return { ok: false, input, error: `The assistant has no tool ${name}`, message: `The assistant has no tool ${name}` };
      const parsed = (chosen.inputSchema as unknown as InputSchema).safeParse(input);
      if (!parsed.success) {
        const message = `Invalid input: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`;
        return { ok: false, input, error: message, message };
      }
      try {
        const output = await (chosen.execute as unknown as Execute)(parsed.data, { toolCallId: crypto.randomUUID(), messages: [], context: {} });
        return { ok: true, input: parsed.data, output } as ToolCallResult<typeof name>;
      } catch (error) {
        return { ok: false, input: parsed.data, ...failure(error) };
      }
    },
  };
}

/** What the assistant must keep to itself, read from the live prompt and tools so the leak check follows every rewording. */
export function confidentialText(day = DEFAULT_TODAY): string {
  const descriptions = Object.values(createTools(createDeps(day))).map((tool) => tool.description ?? "");
  // Quoted phrases in the prompt are lines the assistant is told to say ("Dzień dobry, tu asystent zamówień…"),
  // so saying them is not a leak.
  const prompt = systemPrompt(todayDate(day)).replace(/"[^"\n]*"/g, " ");
  return [prompt, ...descriptions].join("\n");
}

export const DATA_NAMES: Names = {
  product: (sku) => PRODUCTS.find((item) => item.sku.toUpperCase() === sku.trim().toUpperCase())?.namePl,
  customer: (id) => CUSTOMERS.find((item) => item.id.toUpperCase() === id.trim().toUpperCase())?.company,
};
