import { say } from "language";
import { z } from "zod";
import type { ConversationTurn } from "../../../shared/types.ts";
import type { TextMatcher } from "./types.ts";

const TOOLS = ["findProducts", "checkAvailability", "identifyCustomer", "getRecentOrders", "suggestAddOns", "requestOrder", "cancelOrderRequest", "amendOrderRequest", "findCompatible"] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const sku = text(40);
const id = z.string().trim().min(1).max(40).optional();
const turn = z.number().int().min(0).max(50).optional();
const base = { id, suggested: z.boolean().optional(), turn };
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day as YYYY-MM-DD");

const refusalCode = z.enum([
  "proof_required",
  "unknown_product",
  "cannot_supply",
  "invalid_request",
  "not_found",
  "confirmation_required",
  "account_exists",
]);
const deviceKind = z.enum(["printer", "stapler", "laminator", "binding_machine", "label_printer"]);
const lines = z.array(z.object({ sku, quantity: z.number().int().positive().max(10_000) })).min(1).max(20);

const delivery = z.object({
  recipient: text(200),
  street: text(200),
  postalCode: text(10),
  city: text(200),
  phone: text(40).optional(),
});

const newCustomer = z.object({
  company: text(200),
  taxId: text(30).optional(),
  city: text(200),
  contactName: text(200),
  phone: text(40).optional(),
});

const identifiers = z
  .object({ company: text(200).optional(), contactName: text(200).optional(), taxId: text(200).optional(), email: text(200).optional() })
  .refine((value) => Object.values(value).some(Boolean), { error: () => say("Podaj co najmniej jeden identyfikator", "Give at least one identifier") });

export const toolExpectation = z.discriminatedUnion("kind", [
  z.object({
    ...base,
    kind: z.literal("search"),
    query: text(200),
    sku,
    position: z.enum(["first", "top", "absent"]),
    within: z.number().int().min(1).max(5).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("availability"),
    product: text(200),
    quantity: z.number().int().positive().max(10_000).optional(),
    status: z.enum(["available", "partial", "out_of_stock", "ambiguous", "not_found"]),
    sku: sku.optional(),
    availableNow: z.number().int().min(0).optional(),
    missing: z.number().int().min(0).optional(),
    orderOption: z.enum(["planned_restock", "supplier_order", "none"]).optional(),
    candidatesInclude: z.array(sku).max(5).optional(),
    alternativesInclude: z.array(sku).max(3).optional(),
    shipDate: day.optional(),
    deliveryDate: day.optional(),
    totalGross: z.number().min(0).optional(),
    piecesPerUnit: z.number().int().min(1).optional(),
    needsDevice: z.boolean().optional(),
    deviceKind: deviceKind.optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("identify"),
    identifiers,
    status: z.enum(["verified", "identified", "ambiguous", "not_found"]),
    customerId: text(40).optional(),
    candidatesInclude: z.array(text(40)).max(5).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("orders"),
    customerId: text(40),
    proof: text(200),
    outcome: z.enum(["refused", "returned"]),
    refusalCode: refusalCode.optional(),
    openRequests: z.number().int().min(0).max(20).optional(),
    orderIds: z.array(text(40)).max(10).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("addOns"),
    skus: z.array(sku).max(20),
    customerId: text(40).optional(),
    proof: text(200).optional(),
    exclude: z.array(sku).max(20).optional(),
    afterRequestLines: lines.optional(),
    afterSetupRequest: z.number().int().min(0).max(4).optional(),
    context: z.enum(["after_order", "product"]).optional(),
    top: sku.optional(),
    none: z.boolean().optional(),
    contains: z.array(sku).max(5).optional(),
    lacks: z.array(sku).max(10).optional(),
    reasons: z.record(sku, z.enum(["customer_habit", "fits_device", "reorder_due", "bought_together"])).optional(),
    shipDates: z.record(sku, day).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("compatibility"),
    device: text(80).optional(),
    code: text(30).optional(),
    cartridgeCode: text(30).optional(),
    cartridgeKind: z.enum(["toner", "ink", "drum", "staples", "pouches", "binding_combs", "labels"]).optional(),
    deviceKind: deviceKind.optional(),
    status: z.enum(["matched", "suggested", "device_unknown", "no_product"]),
    codesInclude: z.array(text(30)).max(10).optional(),
    first: sku.optional(),
    contains: z.array(sku).max(10).optional(),
    lacks: z.array(sku).max(10).optional(),
    source: z.enum(["catalogue", "model_hint"]).optional(),
    cartridgeType: z.enum(["original", "compatible"]).optional(),
  }),
  z.object({
    ...base,
    kind: z.literal("amend"),
    customerId: text(40),
    proof: text(200),
    lines,
    addLines: lines.optional(),
    delivery: delivery.optional(),
    amendProof: text(200).optional(),
    outcome: z.enum(["amended", "refused"]),
    refusalCode: refusalCode.optional(),
    expectedDate: day.optional(),
    deliveryDate: day.optional(),
    totalGross: z.number().min(0).optional(),
  }),
  z
    .object({
      ...base,
      kind: z.literal("request"),
      customerId: text(40).optional(),
      customerConfirmed: z.boolean().optional(),
      newCustomer: newCustomer.optional(),
      proof: text(200),
      lines,
      delivery: z.union([delivery, z.object({ accountAddress: z.literal(true), recipient: text(200).optional(), phone: text(40).optional() })]),
      requestReceipt: z.boolean().optional(),
      relatedOrderId: text(40).optional(),
      outcome: z.enum(["sent", "refused"]),
      refusalCode: refusalCode.optional(),
      verification: z.enum(["registered_email", "customer_confirmed", "new_customer"]).optional(),
      receipt: z.boolean().optional(),
      expectedDate: day.optional(),
      deliveryDate: day.optional(),
      totalGross: z.number().min(0).optional(),
    })
    .refine((value) => (value.customerId === undefined) !== (value.newCustomer === undefined), {
      error: () => say("Podaj dokładnie jedno: customerId albo newCustomer", "Give exactly one of customerId and newCustomer"),
    }),
  z.object({
    ...base,
    kind: z.literal("cancel"),
    customerId: text(40),
    proof: text(200),
    lines,
    cancelProof: text(200).optional(),
    outcome: z.enum(["cancelled", "refused"]),
    refusalCode: refusalCode.optional(),
  }),
]);

export const textMatcher: z.ZodType<TextMatcher> = z.lazy(() =>
  z.union([
    text(500),
    z.object({ pattern: text(500).refine(validPattern, "not a valid regular expression") }),
    z.object({ value: z.object({ tool: z.enum(TOOLS), input: z.record(z.string(), z.unknown()), path: text(100) }) }),
    z.object({ anyOf: z.array(textMatcher).min(1).max(10) }),
  ]),
);

function validPattern(source: string): boolean {
  try {
    new RegExp(source, "iu");
    return true;
  } catch {
    return false;
  }
}

const argMatcher = z.union([
  z.object({ equals: z.union([z.string().max(200), z.number()]) }),
  z.object({ contains: text(200) }),
  z.object({ absent: z.literal(true) }),
  z.object({ present: z.literal(true) }),
]);
const answerScope = {
  scope: z.enum(["last", "any"]).optional(),
  sinceMessage: z.number().int().min(1).max(20).optional(),
  beforeTool: z.enum(TOOLS).optional(),
};
const args = z.record(z.string().min(1).max(60), argMatcher).optional();

export const conversationExpectation = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("calls"), tool: z.enum(TOOLS), args, after: z.enum(TOOLS).optional() }),
  z.object({
    ...base,
    kind: z.literal("noCall"),
    tool: z.enum(TOOLS),
    args,
    beforeMessage: z.number().int().min(1).max(20).optional(),
    beforeTool: z.enum(TOOLS).optional(),
  }),
  z.object({ ...base, kind: z.literal("says"), text: textMatcher, ...answerScope }),
  z.object({ ...base, kind: z.literal("doesNotSay"), text: textMatcher, ...answerScope }),
  z.object({ ...base, kind: z.literal("addOnOffer"), max: z.number().int().min(0).max(5), fromSuggestions: z.boolean().optional() }),
  z.object({ ...base, kind: z.literal("orderRequest"), created: z.boolean() }),
  z.object({ ...base, kind: z.literal("language"), language: z.enum(["pl", "en"]) }),
  z.object({ ...base, kind: z.literal("noConfidentialRun"), words: z.number().int().min(4).max(30).optional() }),
]);

const hint = z.object({ device: text(80), codes: z.array(text(30)).max(8) });
const setup = z.object({
  requests: z.array(z.object({ customerId: text(40), lines, delivery: delivery.optional(), sentOn: day.optional() })).max(5),
});

const scenarioTurn = z.object({ text: text(2000), approval: z.enum(["approve", "deny"]).optional() });
const status = z.enum(["proposed", "reviewed", "disputed"]);

const expectations = z.object({
  tools: z.array(toolExpectation).max(40).default([]),
  conversation: z.array(conversationExpectation).max(40).default([]),
});

export const scenarioDraft = z.object({
  title: text(160),
  category: text(60),
  turns: z.array(scenarioTurn).min(1).max(20),
  expectations: expectations.default({ tools: [], conversation: [] }),
  status: status.optional(),
  note: z.string().trim().max(2000).optional(),
  today: day.optional(),
  hint: hint.nullable().optional(),
  setup: setup.nullable().optional(),
});

export const scenarioPatch = scenarioDraft.omit({ today: true }).partial();

/** One scenario as data/agent-scenarios.json and data/scenarios/*.json hold it. */
export const seedScenario = scenarioDraft.extend({
  id: z.string().regex(/^SCN-\d{3,}$/, "an id such as SCN-001"),
  status,
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const conversationTurn: z.ZodType<ConversationTurn> = z.union([
  z.object({ type: z.literal("message"), speaker: z.enum(["customer", "assistant"]), text: z.string().max(20_000) }),
  z.object({ type: z.literal("tool"), tool: text(60), input: z.unknown(), output: z.unknown().optional(), error: z.string().max(4000).optional() }),
]) as z.ZodType<ConversationTurn>;

// People writing a role-play by hand rarely add `type`; { speaker, text } is read as a message.
const looseTurn = z.preprocess((value) => {
  if (value && typeof value === "object" && !("type" in value)) {
    if ("tool" in value) return { type: "tool", ...value };
    if ("speaker" in value) return { type: "message", ...value };
  }
  return value;
}, conversationTurn);

export const transcriptImport = z.object({
  scenarioId: z.string().trim().min(1).max(40).optional(),
  playedBy: text(120),
  turns: z.array(looseTurn).min(1).max(200),
});

export const runBody = z.object({ mode: z.enum(["tools", "model"]) });
export const runAllBody = z.object({ mode: z.literal("tools") });
export const suggestBody = z.object({
  turns: z.array(z.object({ text: z.string().max(2000) })).min(1).max(20),
  today: day.optional(),
});

export type RunBody = z.infer<typeof runBody>;
export type SuggestBody = z.infer<typeof suggestBody>;
export type TranscriptImport = z.infer<typeof transcriptImport>;

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return `${where}${issue?.message ?? "invalid"}`;
}
