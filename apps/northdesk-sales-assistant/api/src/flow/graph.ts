import type { GraphEdge, GraphGroup, GraphNode } from "agent-graph";
import { say } from "language";
import type { AgentTools, FlowGraph, FlowHop, FlowPreset } from "../../../shared/types.ts";
import type { AgentDeps, ToolName } from "../agent/tools.ts";

export type StateName = keyof AgentDeps;
export type ToolDependency = StateName | "chatModel";

const COLUMN = [105, 325, 545, 775, 1005] as const;
const TOOL_TOP = 120;
const TOOL_STEP = 64;

export const TOOL_ORDER: ToolName[] = [
  "findProducts",
  "checkAvailability",
  "findCompatible",
  "identifyCustomer",
  "getRecentOrders",
  "suggestAddOns",
  "requestOrder",
  "amendOrderRequest",
  "cancelOrderRequest",
];

const TOOL_SUMMARY: Record<ToolName, string> = {
  findProducts: "Searches the catalogue by Polish and English words and returns up to five matches.",
  checkAvailability:
    "Resolves one product and a quantity to a status, price, ship and delivery dates and approved substitutes. Says when a consumable needs the customer's device first.",
  findCompatible:
    "Finds the consumables that fit a device, or a code or size the customer uses now, from Northdesk's compatibility table. For a printer the table does not know it asks the chat model for an unverified cartridge code.",
  identifyCustomer: "Matches an account by company, contact, tax id or e-mail. Only the registered e-mail makes it verified.",
  getRecentOrders: "With the registered e-mail as proof, returns the latest orders and the open order requests from the chat.",
  suggestAddOns:
    "Returns up to three add-ons, each with its reason: the customer's habit, fits a device in the basket, due for a reorder or often bought together.",
  requestOrder:
    "After the customer confirms in the chat, re-checks every line and opens an order request for staff, with the delivery address the customer typed or, when they ask for it, the company's address on the account, and, when they asked or the account has no NIP, a receipt instead of an invoice. It goes to an account proven by its registered e-mail or confirmed by the customer as theirs, or creates a new account for someone without one. Repeating an identical open request to the same address returns the existing one.",
  amendOrderRequest:
    "After the customer confirms in the chat, adds new lines to an open request and recomputes its totals and dates, or changes its delivery address. Takes the account's registered e-mail or the e-mail the request was sent with.",
  cancelOrderRequest: "Withdraws an open order request, with the account's registered e-mail or the e-mail the request was sent with.",
};

const TOOL_LINE: Record<ToolName, number> = {
  findProducts: 358,
  findCompatible: 366,
  checkAvailability: 410,
  identifyCustomer: 425,
  getRecentOrders: 445,
  suggestAddOns: 472,
  requestOrder: 577,
  amendOrderRequest: 666,
  cancelOrderRequest: 694,
};

/** Every part of the back office a tool can reach; flow/graph.test.ts checks it against what the tools really call. */
export const TOOL_DEPENDENCIES: Record<ToolName, ToolDependency[]> = {
  findProducts: ["inventory"],
  checkAvailability: ["inventory", "supply"],
  findCompatible: ["compatibility", "inventory", "chatModel"],
  identifyCustomer: ["customers"],
  getRecentOrders: ["customers", "orders", "inventory", "orderRequests"],
  suggestAddOns: ["customers", "orderRequests", "inventory", "patterns", "compatibility", "supply"],
  requestOrder: ["customers", "inventory", "supply", "orderRequests", "orders"],
  amendOrderRequest: ["orderRequests", "customers", "inventory", "supply"],
  cancelOrderRequest: ["orderRequests", "customers"],
};

type ToolCall<Name extends ToolName> = { input: Partial<AgentTools[Name]["input"]>; output?: unknown };

/** The dependencies one finished call can have reached, given what it was asked and what it returned. */
export function dependenciesOf<Name extends ToolName>(tool: Name, { input, output }: ToolCall<Name>): ToolDependency[] {
  const all = TOOL_DEPENDENCIES[tool];
  const given = input as Record<string, unknown>;
  const result = (output ?? {}) as Record<string, unknown>;
  return all.filter((dependency) => {
    if (tool === "findCompatible" && dependency === "chatModel") {
      return result.source === "model_hint" || (result.status === "device_unknown" && Boolean(given.device));
    }
    if (tool === "suggestAddOns" && dependency === "customers") return given.customerId !== undefined;
    if (tool === "suggestAddOns" && dependency === "orderRequests") return given.afterRequestId !== undefined;
    if (tool === "requestOrder" && dependency === "orders") return given.relatedOrderId !== undefined;
    return true;
  });
}

const STATE: { id: StateName; label: string; sub: string; y: number; what: string; code: string[] }[] = [
  {
    id: "inventory",
    label: "Inventory",
    sub: "catalogue · stock",
    y: 130,
    what:
      "Products with stock levels and recount requests. The catalogue index matches Polish and English names, units and keywords. Seeded from data/products.json and data/stock.json at start; recount requests and their counts are stored in Postgres and survive a restart.",
    code: ["api/src/backoffice/memory.ts#L70", "api/src/backoffice/catalogue.ts", "api/src/backoffice/availability.ts#L85"],
  },
  {
    id: "supply",
    label: "Supply",
    sub: "terms · substitutes",
    y: 225,
    what:
      "Supplier terms (orderable, lead time, order multiple) and approved substitutes. Decide what can be brought in and when it ships. Seeded from data/supply.json and data/substitutes.json.",
    code: ["api/src/backoffice/memory.ts#L243", "api/src/backoffice/workingDays.ts"],
  },
  {
    id: "compatibility",
    label: "Compatibility",
    sub: "devices → consumables",
    y: 320,
    what:
      "Which codes and sizes each printer, stapler, laminator, binding machine and label printer takes. From data/compatibility.json.",
    code: ["api/src/backoffice/compatibility.ts#L37", "data/compatibility.json"],
  },
  {
    id: "customers",
    label: "Customers",
    sub: "accounts · e-mail proof",
    y: 415,
    what:
      "Customer accounts with the company's address. Matching a company, contact or tax id identifies an account; only the registered e-mail proves it, and only then does the chat see the company's street and postal code. Seeded from data/customers.json on every start; accounts that requestOrder creates for customers without one are stored in Postgres, a row for each, and survive a restart.",
    code: ["api/src/backoffice/memory.ts#L178", "api/src/backoffice/identity.ts#L126", "api/src/backoffice/databaseStore.ts#L103"],
  },
  {
    id: "orders",
    label: "Orders",
    sub: "placed orders",
    y: 510,
    what: "Orders the customer already placed. Read-only in the chat. Seeded from data/orders.json.",
    code: ["api/src/backoffice/memory.ts#L229"],
  },
  {
    id: "patterns",
    label: "Purchase patterns",
    sub: "order history",
    y: 605,
    what:
      "Built once at start from data/orders.json and data/order-archive.json: what each customer buys together, how often they reorder, and what Northdesk customers buy together.",
    code: ["api/src/backoffice/patterns.ts#L83"],
  },
  {
    id: "orderRequests",
    label: "Order requests",
    sub: "open · accepted · rejected",
    y: 700,
    what:
      "Requests customers sent from the chat, each with the contact who sent it, how they were tied to the account (registered e-mail, confirmed in the chat, or a new account), its own delivery address (which the customer can change while the request is open) and whether staff issue a receipt instead of a VAT invoice. Staff accept or reject them in Back office. Nothing is reserved. Stored in Postgres, a row for each, so they survive a restart. One click makes one request however often it is delivered; the same order asked for again by the same sender is not sent until the customer says they want a second one. Staff decide only on the version they saw.",
    code: ["api/src/backoffice/memory.ts#L265", "api/src/backoffice/orderRequests.ts", "api/src/backoffice/databaseStore.ts#L103"],
  },
];

const FIXED_NODES: GraphNode[] = [
  {
    id: "customer",
    label: "Customer",
    sub: "Polish or English",
    kind: "actor",
    x: COLUMN[0],
    y: 70,
    what: "The customer of the Northdesk wholesaler. Types questions, and confirms or declines an order request on the card the chat shows.",
    code: [],
  },
  {
    id: "salesUi",
    label: "Order assistant",
    sub: "ChatPanel · useChat",
    kind: "ui",
    x: COLUMN[0],
    y: 190,
    what:
      "The customer chat. useChat sends the whole conversation on every message and streams the answer back. Tool results become cards; requestOrder and amendOrderRequest wait on a confirmation card, and the answer is sent automatically once the customer responds.",
    code: ["web/src/components/ChatPanel.vue#L49", "web/src/salesChat.ts#L128"],
  },
  {
    id: "scenariosUi",
    label: "Scenarios",
    sub: "test cases",
    kind: "ui",
    x: COLUMN[0],
    y: 350,
    what: "Editable scenarios with expected tool calls and conversation checks, run in tools mode or with the model.",
    code: ["web/src/components/scenarios/ScenariosPanel.vue"],
  },
  {
    id: "qualityUi",
    label: "Quality",
    sub: "Golden Rules review",
    kind: "ui",
    x: COLUMN[0],
    y: 520,
    what: "Recorded and sample conversations, Golden Rules, the judge's verdicts and the reviewer's labels.",
    code: ["web/src/components/quality/QualityPanel.vue"],
  },
  {
    id: "backofficeUi",
    label: "Back office",
    sub: "staff",
    kind: "ui",
    x: COLUMN[0],
    y: 780,
    what: "Staff accept or reject order requests from the chat and resolve stock recounts.",
    code: ["web/src/components/BackOfficePanel.vue"],
  },
  {
    id: "chatRoute",
    label: "POST /api/chat",
    sub: "ChatService · limits",
    kind: "route",
    x: COLUMN[1],
    y: 190,
    what:
      "Validates the body, refuses more than 60 messages or a customer text part over 4000 characters, converts UI messages to model messages and streams runAgent back as UI messages. After a completed answer it saves the whole chat to Quality.",
    code: ["api/src/chat/chat.service.ts#L26", "api/src/chat/chat.controller.ts"],
  },
  {
    id: "scenariosRoutes",
    label: "/api/scenarios",
    sub: "run · batches",
    kind: "route",
    x: COLUMN[1],
    y: 350,
    what: "Lists, edits and runs scenarios, keeps the last runs and batch baselines.",
    code: ["api/src/scenarios/scenarios.controller.ts", "api/src/scenarios/scenarios.service.ts#L104"],
  },
  {
    id: "qualityRoutes",
    label: "/api/quality",
    sub: "evaluate · suggest",
    kind: "route",
    x: COLUMN[1],
    y: 520,
    what: "Conversations, Golden Rules, labels, evaluations and rule suggestions.",
    code: ["api/src/quality/quality.controller.ts", "api/src/quality/quality.service.ts#L77", "api/src/quality/quality.service.ts#L117"],
  },
  {
    id: "backofficeRoutes",
    label: "/api/order-requests",
    sub: "/api/stock",
    kind: "route",
    x: COLUMN[1],
    y: 780,
    what:
      "Staff routes: list and decide order requests, give the sales Invoices of the accepted ones, list stock, request and resolve recounts. Requests and recounts are stored in Postgres.",
    code: ["api/src/backoffice/backoffice.controller.ts", "api/src/backoffice/backoffice.service.ts"],
  },
  {
    id: "chatModel",
    label: "Chat model",
    sub: "CHAT_MODEL · provider API",
    kind: "model",
    x: COLUMN[2],
    y: 70,
    what:
      "The language model chosen by CHAT_MODEL (Google, Anthropic, OpenAI or xAI). It reads the instructions, the conversation and the tool schemas, and answers with text or tool calls. It never computes a price, a date or stock: those come from the tools.",
    code: ["api/src/llm.ts", "api/src/agent/prompt.ts"],
  },
  {
    id: "agentLoop",
    label: "runAgent",
    sub: "streamText · up to 8 steps",
    kind: "agent",
    x: COLUMN[2],
    y: 190,
    what:
      "The agent loop. Each step sends the conversation to the model; a tool call is validated with Zod, run, and its result goes back to the model as the next step. Stops after 8 steps, or earlier when the model answers with text or a tool waits for the customer's approval. Before a confirmation card is shown, the app stops a second requestOrder or amendOrderRequest in the same step, any call whose e-mail, NIP, postal code, city, street or phone the customer never wrote, and a typed address whose postal code is not in its city; the reason goes back to the model and the customer sees nothing.",
    code: ["api/src/agent/agent.ts#L110", "api/src/agent/approval.ts"],
  },
  {
    id: "scenarioRunner",
    label: "Scenario runner",
    sub: "tools · model mode",
    kind: "agent",
    x: COLUMN[2],
    y: 300,
    what:
      "Tools mode calls the tools on a separate world seeded for the scenario, without a model. Model mode plays the scenario's customer turns through the same runAgent as the chat, approvals included, on that separate world.",
    code: ["api/src/scenarios/run.ts#L20", "api/src/scenarios/run.ts#L94", "api/src/scenarios/drive.ts"],
  },
  {
    id: "scenariosDb",
    label: "Scenarios store",
    sub: "Postgres · snapshot",
    kind: "storage",
    x: COLUMN[2],
    y: 400,
    what: "Scenarios, expectations, review status and the last ten runs per mode. Survives a restart.",
    code: ["api/src/scenarios/databaseStore.ts#L6"],
  },
  {
    id: "qualityDb",
    label: "Quality store",
    sub: "Postgres",
    kind: "storage",
    x: COLUMN[2],
    y: 520,
    what:
      "Conversations with their tool calls, marks, labels, Golden Rules and verdicts. Every completed chat answer replaces the stored copy of that chat, which has a row of its own; the rest is one snapshot. Survives a restart.",
    code: ["api/src/quality/databaseStore.ts#L28", "api/src/quality/convert.ts"],
  },
  {
    id: "evaluator",
    label: "Rule evaluator",
    sub: "one question per rule",
    kind: "agent",
    x: COLUMN[2],
    y: 620,
    what:
      "Asks the judge about each active Golden Rule that applies to the conversation and scores kept / (kept + broken).",
    code: ["api/src/quality/evaluator.ts#L67"],
  },
  {
    id: "ruleJudge",
    label: "Rule judge",
    sub: "Jev · JUDGE_MODEL",
    kind: "model",
    x: COLUMN[2],
    y: 710,
    what: "Jev (JEV_API_KEY) or a generative judge (JUDGE_MODEL). Gets the transcript with tool results and one rule, returns a verdict and its confidence.",
    code: ["api/src/quality/ruleJudge.ts#L138", "api/src/judge/jev.ts#L34"],
  },
];

const GROUPS: GraphGroup[] = [
  { id: "browser", label: "Browser · Vue 3", x: 10, y: 14, width: 190, height: 814 },
  { id: "server", label: "NestJS API on Bun · one process", x: 215, y: 14, width: 895, height: 814 },
  { id: "tools", label: "Agent tools · TypeScript", x: 680, y: 72, width: 190, height: 590 },
  { id: "state", label: "Back office state", x: 910, y: 72, width: 190, height: 660 },
];

function edge(from: string, to: string, label: string, secondary = false): GraphEdge {
  return { from, to, label, ...(secondary && { secondary }) };
}

const FIXED_EDGES: GraphEdge[] = [
  edge("customer", "salesUi", "message · confirmation"),
  edge("salesUi", "chatRoute", "whole chat, streamed answer"),
  edge("chatRoute", "agentLoop", "model messages"),
  edge("agentLoop", "chatModel", "instructions, chat, tool schemas"),
  edge("chatRoute", "qualityDb", "transcript after a completed answer"),
  edge("scenariosUi", "scenariosRoutes", "run, edit"),
  edge("scenariosRoutes", "scenariosDb", "scenarios and runs"),
  edge("scenariosRoutes", "scenarioRunner", "run one scenario"),
  edge("scenarioRunner", "agentLoop", "model mode: same runAgent"),
  edge("qualityUi", "qualityRoutes", "evaluate, label, mark"),
  edge("qualityRoutes", "qualityDb", "transcripts, rules, verdicts"),
  edge("qualityRoutes", "evaluator", "evaluate a conversation"),
  edge("evaluator", "ruleJudge", "one rule at a time"),
  edge("qualityRoutes", "chatModel", "draft Golden Rules", true),
  edge("backofficeUi", "backofficeRoutes", "decide, recount"),
  edge("backofficeRoutes", "orderRequests", "accept or reject"),
  edge("backofficeRoutes", "inventory", "stock and recounts", true),
];

export type ToolInfo = { description?: unknown };

/**
 * The graph of the running app. Which tools exist, which need approval and what the model reads about them
 * come from the tools the chat really uses, so the tab cannot describe a tool the agent does not have.
 */
export function buildFlowGraph(tools: Record<ToolName, ToolInfo>, approval: Partial<Record<ToolName, unknown>>): FlowGraph {
  const toolNodes: GraphNode[] = TOOL_ORDER.map((name, index) => ({
    id: name,
    label: name,
    sub: approval[name] ? "customer confirms first" : undefined,
    kind: "tool",
    x: COLUMN[3],
    y: TOOL_TOP + index * TOOL_STEP,
    what: TOOL_SUMMARY[name],
    modelText: typeof tools[name].description === "string" ? tools[name].description : undefined,
    code: [`api/src/agent/tools.ts#L${TOOL_LINE[name]}`],
    ...(approval[name] ? { needsApproval: true } : {}),
  }));
  const stateNodes: GraphNode[] = STATE.map(({ id, label, sub, y, what, code }) => ({
    id,
    label,
    sub,
    kind: "state",
    x: COLUMN[4],
    y,
    what,
    code,
  }));
  const toolEdges = TOOL_ORDER.flatMap((name) => [
    edge("agentLoop", name, approval[name] ? "after the customer confirms" : "input validated by Zod"),
    ...TOOL_DEPENDENCIES[name].map((dependency) =>
      dependency === "chatModel"
        ? edge(name, dependency, "cartridge code for an unknown printer", true)
        : edge(name, dependency, "reads" + (writes(name, dependency) ? " and writes" : "")),
    ),
  ]);
  return {
    width: 1120,
    height: 840,
    nodes: [...FIXED_NODES, ...toolNodes, ...stateNodes],
    edges: [...FIXED_EDGES, ...toolEdges],
    groups: GROUPS,
    presets: presets(),
  };
}

function writes(tool: ToolName, dependency: ToolDependency): boolean {
  if (dependency === "customers") return tool === "requestOrder";
  return dependency === "orderRequests" && (tool === "requestOrder" || tool === "amendOrderRequest" || tool === "cancelOrderRequest");
}

export function hopsThrough(...ids: string[]): FlowHop[] {
  return ids.slice(1).map((to, index) => ({ from: ids[index] as string, to }));
}

const presets = (): FlowPreset[] => [
  {
    id: "staff-decision",
    label: say("Obsługa rozpatruje prośbę o zamówienie", "Staff decide an order request"),
    description: say("Co się dzieje, gdy prośba klienta trafi do zaplecza.", "What happens after a customer's request reaches Back office."),
    steps: [
      {
        title: say("Obsługa otwiera zaplecze", "Staff open Back office"),
        detail: say("Lista otwartych próśb pochodzi z tej samej tabeli w Postgresie, do której zapisuje requestOrder z czatu.", "The list of open requests comes from the same Postgres table the chat's requestOrder writes to."),
        hops: hopsThrough("backofficeUi", "backofficeRoutes", "orderRequests"),
      },
      {
        title: say("Obsługa przyjmuje lub odrzuca", "Staff accept or reject"),
        detail: say("POST /api/order-requests/:id/decide. Rozpatrzonej prośby nie można już zmienić ani wycofać w czacie.", "POST /api/order-requests/:id/decide. A decided request can no longer be amended or withdrawn in the chat."),
        hops: hopsThrough("backofficeUi", "backofficeRoutes", "orderRequests"),
      },
      {
        title: say("Czat widzi decyzję", "The chat sees the decision"),
        detail: say("Gdy klient znów zapyta, getRecentOrders poda tylko otwarte prośby, a amendOrderRequest odmówi zmiany rozpatrzonej.", "Next time the customer asks, getRecentOrders lists only open requests, and amendOrderRequest refuses a decided one."),
        hops: [...hopsThrough("agentLoop", "getRecentOrders", "orderRequests")],
      },
    ],
  },
  {
    id: "new-customer-request",
    label: say("Zamówienie bez konta", "Order without an account"),
    description: say("Osoba bez konta w Northdesk wysyła z czatu prośbę o zamówienie.", "Someone with no Northdesk account sends an order request from the chat."),
    steps: [
      {
        title: say("Asystent szuka konta", "The assistant looks for an account"),
        detail: say("identifyCustomer z podaną firmą, NIP-em i adresem e-mail nic nie znajduje.", "identifyCustomer with the company, tax id and e-mail the customer gave finds none."),
        hops: hopsThrough("agentLoop", "identifyCustomer", "customers"),
      },
      {
        title: say("Klient potwierdza prośbę", "The customer confirms the request"),
        detail: say("requestOrder z newCustomer i adresem e-mail klienta jako dowodem. Gdy konto z tym NIP-em lub adresem już jest, narzędzie odmawia z kodem account_exists, a asystent pyta, czy to firma klienta.", "requestOrder with newCustomer and the customer's e-mail as proof. An account with that tax id or e-mail is refused with account_exists, and the assistant asks whether that company is theirs."),
        hops: hopsThrough("customer", "salesUi", "chatRoute", "agentLoop", "requestOrder"),
      },
      {
        title: say("Konto i prośba są zapisane", "The account and the request are saved"),
        detail: say("Najpierw sprawdzane są pozycje, potem powstaje nowe konto CUS-####, a prośba dostaje oznaczenie new_customer. NIP jest opcjonalny: bez niego prośby z tego konta mają oznaczenie receipt, więc obsługa wystawia paragon zamiast faktury VAT. Oba zapisy trafiają do Postgresa razem albo wcale i przetrwają restart.", "The lines are checked first, then a new CUS-#### account is created and the request is marked new_customer. The NIP is optional: without one the account has no tax id and its requests are marked receipt, so staff issue a receipt instead of a VAT invoice. Both are stored in Postgres, together or not at all, and survive a restart."),
        hops: [...hopsThrough("requestOrder", "customers"), ...hopsThrough("requestOrder", "orderRequests")],
      },
      {
        title: say("Obsługa decyduje na zapleczu", "Staff decide in Back office"),
        detail: say("Obsługa widzi kontakt i sposób powiązania nadawcy z kontem, a prośbę przyjmuje lub odrzuca jak każdą inną.", "Staff see the contact and how the sender was tied to the account, and accept or reject the request as any other."),
        hops: hopsThrough("backofficeUi", "backofficeRoutes", "orderRequests"),
      },
    ],
  },
  {
    id: "quality-evaluation",
    label: say("Ocena rozmowy", "Evaluate a conversation"),
    description: say("Osoba oceniająca uruchamia sędziego złotych reguł na zapisanym czacie.", "A reviewer runs the Golden Rules judge on a saved chat."),
    steps: [
      {
        title: say("Czat został zapisany", "The chat was saved"),
        detail: say("Po każdej gotowej odpowiedzi ChatService zapisuje cały czat z wywołaniami narzędzi jako CH-<id czatu>.", "After each completed answer, ChatService stores the whole chat with its tool calls as CH-<chat id>."),
        hops: hopsThrough("chatRoute", "qualityDb"),
      },
      {
        title: say("Osoba oceniająca prosi o ocenę", "Reviewer asks for an evaluation"),
        detail: say("POST /api/quality/conversations/:id/evaluate czyta zapis rozmowy i aktywne reguły.", "POST /api/quality/conversations/:id/evaluate reads the transcript and the active rules."),
        hops: [...hopsThrough("qualityUi", "qualityRoutes", "qualityDb")],
      },
      {
        title: say("Sędzia odpowiada reguła po regule", "The judge answers rule by rule"),
        detail: say("Każda pasująca reguła to jedno pytanie do Jeva albo sędziego generatywnego, razem z zapisem rozmowy i wynikami narzędzi.", "Each applicable rule is one question to Jev or the generative judge, with the transcript and tool results."),
        hops: hopsThrough("qualityRoutes", "evaluator", "ruleJudge"),
      },
      {
        title: say("Werdykty są zapisane i widoczne", "Verdicts are saved and shown"),
        detail: say("Wynik = kept / (kept + broken); uncertain i not_applicable się nie liczą.", "Score = kept / (kept + broken); uncertain and not_applicable do not count."),
        hops: hopsThrough("evaluator", "qualityRoutes", "qualityDb", "qualityRoutes", "qualityUi"),
      },
    ],
  },
  {
    id: "rule-suggestions",
    label: say("Podpowiadanie złotych reguł", "Suggest Golden Rules"),
    description: say("Szkice z rozmów oznaczonych jako dobre lub złe.", "Drafts from the conversations a reviewer marked good or bad."),
    steps: [
      {
        title: say("Osoba oceniająca prosi o podpowiedzi", "Reviewer asks for suggestions"),
        detail: say("Wysyłane są tylko rozmowy z oznaczeniem Dobra lub Zła.", "Only conversations with a Good or Bad mark are sent."),
        hops: hopsThrough("qualityUi", "qualityRoutes", "qualityDb"),
      },
      {
        title: say("Model czatu pisze szkice reguł", "The chat model drafts rules"),
        detail: say("Szkice zapisują się jako reguły robocze; sędzia używa reguły dopiero po jej włączeniu.", "The drafts are saved as draft rules; the judge uses a rule only after a reviewer activates it."),
        hops: hopsThrough("qualityRoutes", "chatModel", "qualityRoutes", "qualityDb"),
      },
    ],
  },
  {
    id: "scenario-run",
    label: say("Uruchomienie scenariusza z modelem", "Run a scenario with the model"),
    description: say("Odtwarza zapisanego klienta na prawdziwym agencie, w osobnym środowisku.", "Replays a scripted customer through the real agent on a separate world."),
    steps: [
      {
        title: say("Tester uruchamia scenariusz", "Tester runs a scenario"),
        detail: say("POST /api/scenarios/:id/run w trybie model. Tryb tools pomija model i sprawdza tylko oczekiwane wywołania narzędzi.", "POST /api/scenarios/:id/run with mode model. Tools mode skips the model and checks the expected tool calls only."),
        hops: hopsThrough("scenariosUi", "scenariosRoutes", "scenariosDb", "scenariosRoutes", "scenarioRunner"),
      },
      {
        title: say("Wiadomości klienta ze scenariusza trafiają do runAgent", "The scenario's customer turns go to runAgent"),
        detail: say("Te same instrukcje, narzędzia i potwierdzenia co w czacie, ale w środowisku przygotowanym dla scenariusza, więc prawdziwe stany i prośby pozostają nietknięte.", "Same instructions, tools and approval as the chat, but on a world seeded for the scenario, so the live stock and requests are untouched."),
        hops: hopsThrough("scenarioRunner", "agentLoop", "chatModel", "agentLoop", "checkAvailability", "inventory"),
      },
      {
        title: say("Testy i przebieg są zapisane", "Checks and the run are saved"),
        detail: say("Oczekiwane wywołania narzędzi i testy rozmowy dają wynik pozytywny lub negatywny; zostaje dziesięć ostatnich przebiegów w każdym trybie.", "Expected tool calls and conversation checks give pass or fail; the last ten runs per mode are kept."),
        hops: hopsThrough("agentLoop", "scenarioRunner", "scenariosRoutes", "scenariosDb", "scenariosRoutes", "scenariosUi"),
      },
    ],
  },
];
