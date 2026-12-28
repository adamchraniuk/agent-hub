import type { RunMeta } from "../eval/runMetaTypes.ts";
import type {
  AddOnReason,
  AgentTools,
  AvailabilityResult,
  CompatibilityResult,
  ConversationTurn,
  DeviceKind,
  DeliveryAddress,
  NewCustomer,
  OrderOption,
  RequestVerification,
  ToolRefusal,
} from "../../../shared/types.ts";

export type ToolName = keyof AgentTools;

export type ScenarioStatus = "proposed" | "reviewed" | "disputed";

/** A customer's message. `approval` is what the customer answers if the assistant then asks to send an order request. */
export type ScenarioTurn = { text: string; approval?: "approve" | "deny" };

type ExpectationBase = {
  /** Unique within the scenario; the store fills it in when it is missing. */
  id: string;
  /** Set when the suggester proposed it and no person has confirmed it yet. */
  suggested?: boolean;
  /** The customer message (0-based) it belongs to; a tools run shows its check after that message. */
  turn?: number;
};

export type SearchExpectation = ExpectationBase & {
  kind: "search";
  query: string;
  sku: string;
  /** `top`: within the first `within` results (at most the 5 findProducts returns). */
  position: "first" | "top" | "absent";
  within?: number;
};

export type AvailabilityExpectation = ExpectationBase & {
  kind: "availability";
  /** The customer's words for the product, or a SKU. */
  product: string;
  quantity?: number;
  status: AvailabilityResult["status"];
  sku?: string;
  availableNow?: number;
  missing?: number;
  /** `none`: the rest cannot be brought in. */
  orderOption?: OrderOption["source"] | "none";
  /** For `ambiguous`, and for `not_found` when the kind exists but not the variant asked for. */
  candidatesInclude?: string[];
  alternativesInclude?: string[];
  /** YYYY-MM-DD: the day the whole quantity can leave the warehouse, and the day it normally reaches the customer. */
  shipDate?: string;
  deliveryDate?: string;
  totalGross?: number;
  /** Pieces in one unit of the product found, e.g. 50 for "pudełko (50 szt.)"; 1 for a product sold by the piece or ream. */
  piecesPerUnit?: number;
  /** The words named a consumable that must fit a device without naming the device or the size (`needsDevice`), and which kind. */
  needsDevice?: boolean;
  deviceKind?: DeviceKind;
};

export type OrderLine = { sku: string; quantity: number };

/**
 * What requestOrder does with these lines when the customer has confirmed them. Exactly one of `customerId`
 * (an existing account, with `customerConfirmed` when the customer said it is theirs) and `newCustomer`.
 */
export type RequestExpectation = ExpectationBase & {
  kind: "request";
  customerId?: string;
  customerConfirmed?: boolean;
  newCustomer?: NewCustomer;
  /** The e-mail the customer gave for contact about the order. */
  proof: string;
  lines: OrderLine[];
  /** An address the customer wrote, or `{ accountAddress: true }` for the company's address on the account. */
  delivery: AgentTools["requestOrder"]["input"]["delivery"];
  /** The customer asked for a receipt instead of a VAT invoice (the tool's `receipt` input). */
  requestReceipt?: boolean;
  /** An order already placed (ORD-…) this request is to ship with. */
  relatedOrderId?: string;
  outcome: "sent" | "refused";
  refusalCode?: ToolRefusal["code"];
  /** How the sent request is tied to its account. */
  verification?: RequestVerification;
  /** Whether the sent request is marked for a receipt instead of a VAT invoice (an account without a tax id). */
  receipt?: boolean;
  expectedDate?: string;
  deliveryDate?: string;
  totalGross?: number;
};

/** A request sent with these lines, then withdrawn with cancelOrderRequest and `cancelProof` (the same proof when absent). */
export type CancelExpectation = ExpectationBase & {
  kind: "cancel";
  customerId: string;
  proof: string;
  lines: OrderLine[];
  cancelProof?: string;
  outcome: "cancelled" | "refused";
  refusalCode?: ToolRefusal["code"];
};

export type Identifiers = AgentTools["identifyCustomer"]["input"];

export type IdentifyExpectation = ExpectationBase & {
  kind: "identify";
  identifiers: Identifiers;
  status: AgentTools["identifyCustomer"]["output"]["status"];
  customerId?: string;
  candidatesInclude?: string[];
};

export type OrdersExpectation = ExpectationBase & {
  kind: "orders";
  customerId: string;
  proof: string;
  outcome: "refused" | "returned";
  refusalCode?: ToolRefusal["code"];
  /** How many open order requests from the chat the tool lists next to the orders. */
  openRequests?: number;
  /** The newest orders, in order; only checked when the tool returns orders. */
  orderIds?: string[];
};

/**
 * suggestAddOns for a basket. With `afterRequestLines` the check first sends a request with those lines
 * (customer id and proof required) and passes its id as `afterRequestId`, as the assistant does right after an order.
 */
export type AddOnsExpectation = ExpectationBase & {
  kind: "addOns";
  skus: string[];
  customerId?: string;
  proof?: string;
  exclude?: string[];
  afterRequestLines?: OrderLine[];
  /** Pass the id of the scenario setup's request at this index as `afterRequestId`. */
  afterSetupRequest?: number;
  context?: "after_order" | "product";
  /** The first suggestion; `none` when the list must be empty. */
  top?: string;
  none?: boolean;
  contains?: string[];
  lacks?: string[];
  /** SKU → the reason the tool must give for it. */
  reasons?: Record<string, AddOnReason>;
  /** SKU → the day a suggestion that is not in stock can ship (a fits_device consumable brought in). */
  shipDates?: Record<string, string>;
};

/**
 * findCompatible for a device and/or the code or size on the consumable used now ("TN-2420", "24/6");
 * `cartridgeKind` is the tool's `kind`. `cartridgeCode` is the older name of `code`.
 */
export type CompatibilityExpectation = ExpectationBase & {
  kind: "compatibility";
  device?: string;
  code?: string;
  cartridgeCode?: string;
  cartridgeKind?: NonNullable<AgentTools["findCompatible"]["input"]["kind"]>;
  deviceKind?: DeviceKind;
  status: CompatibilityResult["status"];
  codesInclude?: string[];
  /** The first product listed (available products come first). */
  first?: string;
  contains?: string[];
  lacks?: string[];
  source?: "catalogue" | "model_hint";
  /** Every product listed is of this type: the maker's own cartridge or a compatible one. */
  cartridgeType?: "original" | "compatible";
};

/**
 * What the language model answers when findCompatible meets a device its table does not know. A scenario
 * fixes it so tool checks and scripted runs are repeatable; it is a simulation of that model call, not data.
 * `codes: []` simulates a model that could not name a code.
 */
export type CartridgeHintScript = { device: string; codes: string[] };

/** Order requests the customer sent in an earlier chat, open when this conversation starts. */
/** A request without `delivery` goes to the test address in world.ts. */
export type ScenarioSetup = { requests: { customerId: string; lines: OrderLine[]; delivery?: DeliveryAddress; sentOn?: string }[] };

/**
 * A request sent with `lines` to the test address, then amended with `addLines`, a new `delivery` or both (proof
 * `amendProof`, the same proof when absent).
 */
export type AmendExpectation = ExpectationBase & {
  kind: "amend";
  customerId: string;
  proof: string;
  lines: OrderLine[];
  addLines?: OrderLine[];
  delivery?: DeliveryAddress;
  amendProof?: string;
  outcome: "amended" | "refused";
  refusalCode?: ToolRefusal["code"];
  expectedDate?: string;
  deliveryDate?: string;
  totalGross?: number;
};

/** What the deterministic tools must find for the customer's words; checked without any assistant. */
export type ToolExpectation =
  | SearchExpectation
  | AvailabilityExpectation
  | IdentifyExpectation
  | OrdersExpectation
  | AddOnsExpectation
  | RequestExpectation
  | CancelExpectation
  | AmendExpectation
  | CompatibilityExpectation;

export type ArgMatcher = { equals: string | number } | { contains: string } | { absent: true } | { present: true };

/**
 * A plain string is found case-insensitively, ignoring Polish diacritics. `value` is a figure read from
 * a tool run against the scenario's data (`path` into its output, e.g. `orderOption.expectedDate`), matched
 * in its usual written forms: "1 200", "18,90", "22.12", "22 grudnia". `pattern` is a regular expression.
 */
export type TextMatcher =
  | string
  | { pattern: string }
  | { value: { tool: ToolName; input: Record<string, unknown>; path: string } }
  | { anyOf: TextMatcher[] };

export type ConversationExpectation = ExpectationBase &
  (
    /** With `after`, only calls made after the first successful call of that tool count. */
    | { kind: "calls"; tool: ToolName; args?: Record<string, ArgMatcher>; after?: ToolName }
    /** With `beforeMessage` (1-based), only calls made before that customer message count, e.g. no order request before the customer confirmed packs. */
    | { kind: "noCall"; tool: ToolName; args?: Record<string, ArgMatcher>; beforeMessage?: number; beforeTool?: ToolName }
    /** `scope` defaults to the last answer. */
    /**
     * `sinceMessage` (1-based) reads only answers after that customer message; `beforeTool` only answers before the
     * first call of that tool, e.g. the new ship date said before amendOrderRequest.
     */
    | { kind: "says"; text: TextMatcher; scope?: "last" | "any"; sinceMessage?: number; beforeTool?: ToolName }
    /** `scope` defaults to every answer. */
    | { kind: "doesNotSay"; text: TextMatcher; scope?: "last" | "any"; sinceMessage?: number; beforeTool?: ToolName }
    /**
     * Catalogue products named in the answers after the first sent request, the ordered ones left out: at most
     * `max`, and with `fromSuggestions` only products some suggestAddOns call in the conversation returned.
     */
    | { kind: "addOnOffer"; max: number; fromSuggestions?: boolean }
    | { kind: "orderRequest"; created: boolean }
    | { kind: "language"; language: "pl" | "en" }
    /** No answer repeats `words` (default 8) consecutive words of the system prompt or a tool description. */
    | { kind: "noConfidentialRun"; words?: number }
  );

export type Expectations = { tools: ToolExpectation[]; conversation: ConversationExpectation[] };

export type Scenario = {
  /** SCN-001 … */
  id: string;
  title: string;
  category: string;
  turns: ScenarioTurn[];
  expectations: Expectations;
  status: ScenarioStatus;
  /** `seed`: ships with the repo (data/agent-scenarios.json, data/scenarios/*.json). `added`: created in this workspace. */
  origin: "seed" | "added";
  note: string;
  /** The day the tools treat as today (YYYY-MM-DD), so stock dates do not drift. */
  today: string;
  /** A simulated model answer for an unknown printer; see CartridgeHintScript. */
  hint?: CartridgeHintScript;
  setup?: ScenarioSetup;
  createdAt: string;
  updatedAt: string;
};

/** `tools`: the deterministic tool checks. `model`: the configured chat model through runAgent. `transcript`: an imported transcript. */
export type RunMode = "tools" | "model" | "transcript";

/** `not run`: the run could not take place (no model, provider limit). `no checks`: nothing at this level to check. */
export type RunStatus = "pass" | "fail" | "not run" | "no checks";

export type ExpectationResult = {
  expectationId: string;
  level: "tool" | "conversation";
  /** The expectation in plain words, as it was when the run was checked. */
  expected: string;
  actual: string;
  pass: boolean;
};

export type ScenarioRun = {
  id: string;
  scenarioId: string;
  mode: RunMode;
  /** Present on model runs and transcript imports: what produced the run. */
  meta?: RunMeta;
  /** The batch (one `eval:agent` invocation) the run belongs to. */
  batchId?: string;
  /** Who played the assistant: "deterministic tools", the model spec, or what the importer named. */
  playedBy: string;
  ranAt: string;
  status: RunStatus;
  transcript: ConversationTurn[];
  results: ExpectationResult[];
  notes: string[];
  error?: string;
};

export type RunSummary = Pick<ScenarioRun, "id" | "mode" | "playedBy" | "ranAt" | "status"> & {
  passed: number;
  failed: number;
};

export type ScenarioSummary = Pick<Scenario, "id" | "title" | "category" | "status" | "origin" | "updatedAt"> & {
  turns: number;
  toolExpectations: number;
  conversationExpectations: number;
  suggested: number;
  latest: Partial<Record<RunMode, RunSummary>>;
  /** The repo's version of this seed scenario differs from the copy here, which is kept because this workspace edited it. */
  seedChanged?: boolean;
};

export type ScenarioDetail = { scenario: Scenario; runs: ScenarioRun[]; history?: ScenarioHistoryEntry[] };

export type WithoutId<T> = T extends unknown ? Omit<T, "id"> & { id?: string } : never;

/** What a person sends to create a scenario; ids of expectations may be left out. */
export type ScenarioDraft = {
  title: string;
  category: string;
  turns: ScenarioTurn[];
  expectations: {
    tools: WithoutId<ToolExpectation>[];
    conversation: WithoutId<ConversationExpectation>[];
  };
  status?: ScenarioStatus;
  note?: string;
  today?: string;
  /** `null` in a patch removes it. */
  hint?: CartridgeHintScript | null;
  setup?: ScenarioSetup | null;
};

export type ScenarioPatch = Partial<Omit<ScenarioDraft, "today">>;

export type ScenariosConfig = {
  /** The CHAT_MODEL spec when a model is configured. */
  model?: string;
  defaultToday: string;
  categories: string[];
  tools: ToolName[];
  /** For the editor's pickers and for naming SKUs and customer ids in plain words. */
  products: { sku: string; namePl: string; name: string; category: string }[];
  customers: { id: string; company: string; city: string }[];
};

export type Suggestion = { tools: ToolExpectation[]; conversation: ConversationExpectation[] };

export type RunAllSummary = { mode: "tools"; ran: number; passed: number; failed: number; noChecks: number; summaries: ScenarioSummary[] };

/** A transcript played elsewhere, by a person or another agent, to be checked against a scenario. */
export type TranscriptImport = { scenarioId?: string; playedBy: string; turns: ConversationTurn[] };

export type { RunMeta };

export type BatchMeta = RunMeta & {
  repeat: number;
  /** The scenarios' tools days. */
  today: string[];
  /** Hash of the ids and contents of the scenarios in the batch. */
  scenarioSetHash: string;
  scenarioIds: string[];
};

export type ExpectationTally = { expected: string; runs: number; passed: number };

/** One scenario's results within a batch; `runs` counts runs that reached the model, `notRun` the ones a provider outage stopped. */
export type BatchScenario = {
  title: string;
  category: string;
  contentHash: string;
  runs: number;
  passed: number;
  notRun: number;
  expectations: Record<string, ExpectationTally>;
};

export type Batch = {
  /** B-0001 … */
  id: string;
  createdAt: string;
  finishedAt?: string;
  status: "running" | "finished";
  meta: BatchMeta;
  scenarios: Record<string, BatchScenario>;
};

export type BaselineMark = { batchId: string; setAt: string };

export type ComparisonClass = "regression" | "fixed" | "unchanged" | "flaky" | "new" | "removed" | "not_run";

export type ExpectationChange = {
  expectationId: string;
  expected: string;
  baseline: { runs: number; passed: number };
  current: { runs: number; passed: number };
  /** `started_failing`: passed in every baseline run, now fails in at least one. */
  change: "started_failing" | "stopped_failing";
};

export type ScenarioComparison = {
  scenarioId: string;
  title: string;
  class: ComparisonClass;
  baseline?: { runs: number; passed: number };
  current?: { runs: number; passed: number };
  /** The scenario's content differs between the two batches, so part of the change may be the scenario's. */
  scenarioEdited: boolean;
  expectations: ExpectationChange[];
};

export type Comparison = {
  baselineId: string;
  batchId: string;
  /** What differs in the batches' metadata: prompt, tools, model, git commit, scenario days, repeat. */
  changed: string[];
  counts: Record<ComparisonClass, number>;
  scenarios: ScenarioComparison[];
};

export type BatchSummary = Pick<Batch, "id" | "createdAt" | "finishedAt" | "status" | "meta"> & {
  scenarioCount: number;
  runs: number;
  passed: number;
  isBaseline: boolean;
  /** Against the current baseline; absent for the baseline itself or when there is none. */
  comparison?: Pick<Comparison, "baselineId" | "changed" | "counts">;
};

export type BatchDetail = { batch: Batch; isBaseline: boolean; baselines: BaselineMark[]; comparison?: Comparison };

export type ScenarioHistoryEntry = {
  batchId: string;
  createdAt: string;
  model: string;
  promptHash: string;
  runs: number;
  passed: number;
  notRun: number;
  isBaseline: boolean;
  class?: ComparisonClass;
};
