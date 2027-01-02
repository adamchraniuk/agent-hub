import type { AgentGraph, GraphHop } from "agent-graph";
import type { UIMessage, UIMessageStreamWriter } from "ai";
import type { Role } from "auth-client";
import type { Both, Language, Say } from "language";
import type { PcLine } from "pc-drawing";
import type { OrderState } from "./agents/vendor/northdesk/types";

export const AGENT_IDS = ["northdesk", "pc-builder", "parcel", "writing", "invoices"] as const;
export type AgentId = (typeof AGENT_IDS)[number];
export const agentNames = (say: Say): Record<AgentId | "hub", string> => ({
  northdesk: say("Zamówienia z hurtowni", "Office supplies"), "pc-builder": say("Składanie komputera", "PC builder"), parcel: say("Działki", "Plots of land"), writing: say("Tłumaczenie i korekta", "Translation and correction"), invoices: say("Faktury", "Invoices"), hub: "Hub",
});

export interface RouteDecision {
  /** "self": the message is for the hub itself. "none": for nobody in the team, and the hub says so. */
  decision: "stay" | "handoff" | "clarify" | "none" | "self";
  agentId: AgentId | null;
  by: "rule" | "model" | "rules-fallback";
  reason: string;
  question?: string;
  ms: number;
}

export type HubMetadata = {
  agentId: AgentId | "hub";
  runId: string;
  stopped?: boolean;
  /** The agent's own part of the user's message, when the message was split between agents. */
  asked?: string;
  /** Not an answer: a version of an Artifact, put here because the user goes on from it. */
  continued?: true;
};

/** A file that a person added to a message. The hub has only its name and the number under which its agent keeps it. */
export interface FileRef {
  agentId: AgentId;
  id: string;
  name: string;
}
/** What a button on a card tells its agent besides the words of the message. Only the agent reads `data`. */
export interface CardAct {
  agentId: AgentId;
  data: Record<string, unknown>;
}
/** Which files an agent takes with a message. */
export interface TakenFiles {
  /** Extensions with the dot, in small letters. */
  kinds: { extensions: string[]; maxBytes: number }[];
  atOnce: number;
}
export type FilesOffer = TakenFiles & { agentId: AgentId };

/** The agent keeps no conversation: it gets all of this back with the next message, and the hub draws only `cards`. */
export interface PcBuildsData {
  summary?: string;
  /** Missing in answers saved before the agent sent ready cards. */
  cards?: {
    name: string;
    total: string;
    budget: string;
    lines: PcLine[];
    ok: boolean;
    verdict: string;
    checks: { title: string; detail: string }[];
  }[];
  proposals?: { name: string }[];
  /** The build that the user picked in words. */
  chosen?: string;
  shortage?: unknown;
}

export interface TextData {
  title: string;
  result: string;
  /** In the order of the text. A `blocked` one is not in the result, because something would be lost. Nor is one that the person `left`. */
  changes: { before: string; after: string; reason: string; blocked: string; left?: boolean }[];
  /** What the agent corrected and where each change stands in it. Missing in other texts, and in cards saved before the agent sent it. `id` names this state of the card, for the act that changes it. */
  source?: { id: string; text: string; at: number[] };
  notes: string;
  /** What the source has and the result lost. */
  warnings: string[];
}
/** The text on which the agent worked: from the card when it has it, otherwise from the conversation. */
export interface TextBefore {
  text: string;
  /** False when it is the whole message, with the request in it. */
  exact: boolean;
}

export interface ParcelData {
  /** The main plot, when several make one site. */
  parcelId: string;
  /** All plots of a site of several, the main one first. */
  plots?: string[];
  area: number;
  zone: string | null;
  variants: number;
  zoningRead: boolean;
  zoningConfirmed: boolean;
}

/** What an answer about Invoices is about. The window shows the same. */
export interface InvoicesView {
  company?: string;
  month?: string;
  state?: string;
  invoice?: string;
  message?: string;
  /** An import that waits for a company, which the person picks in the window. */
  import?: string;
  finding?: string;
  tab?: "queue" | "add";
}

/** What the app of the plots shows: a project, or the map at a place. */
export interface PlotsView {
  parcel?: string;
  at?: string;
}

export const PLOT_ID = /^\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?$/;

/** From the first on the desk to the last. */
export const WAITING_KINDS = ["order", "blocking", "message", "import", "finding", "plot", "invoices"] as const;
export type WaitingKind = (typeof WAITING_KINDS)[number];
/** The agents that the desk asks what waits for the person, and what each may name. An agent joins the desk with an entry here. The hub knows its own cards itself. */
export const WAITING_FROM = { invoices: ["blocking", "message", "import", "finding", "invoices"], parcel: ["plot"] } as const satisfies Partial<Record<AgentId, readonly WaitingKind[]>>;
export type WaitingAgent = keyof typeof WAITING_FROM;
export const WAITING_AGENTS = Object.keys(WAITING_FROM) as WaitingAgent[];
export type WaitingSource = "hub" | WaitingAgent;
export const sourceOf = (kind: WaitingKind): WaitingSource => WAITING_AGENTS.find((agent) => (WAITING_FROM[agent] as readonly WaitingKind[]).includes(kind)) ?? "hub";
/** Where a thing opens: a conversation, a view of the invoices, or the main plot of a project with the variant to begin with. */
export type Opens = { conversation: string } | { view: InvoicesView } | { plot: string; variant?: number };
export const MAX_REASON = 500;
export interface WaitingAnswer { things: WaitingThing[]; /** How many the person meets on the screen of the agent, going one by one. */ matters?: number; /** The agent has not counted everything yet, so it tells nothing and has to be asked again. */ counting?: boolean }
/** Something that only the person can move on. The texts are ready. It says where the decision is made. */
export interface WaitingThing {
  id: string;
  kind: WaitingKind;
  title: string;
  /** For whom it is, or empty when nobody knows yet. */
  company: string;
  detail: string;
  amount: string;
  /** What the button does. */
  action: string;
  /** How many invoices, findings or imports this one row stands for. */
  many: number;
  /** From when it waits, or null when nobody knows. */
  since: string | null;
  /** The invoice whose trail begins here. */
  invoice?: string;
  opens: Opens;
  /** It may be closed as fine on the desk. Without ready reasons the person has to write one. */
  fine?: { reasons: string[] };
  /** Somebody else was asked about it, and it waits for the person again from the day `until`. */
  answer?: { asked: string; until: string };
  /** Things with the same key are one row, from two up. `name` tells this one from the others, and `opens` is where the whole row leads. */
  alike?: { key: string; name: string; title: string; detail: string; opens: Opens };
  /** The person put it off until this day. */
  later?: { until: string };
  /** Which of the matters of its agent it stands for. The desk shows one such row for an app of the hub, and the way to the rest. */
  matters?: string[];
}

export interface InvoicesData {
  title: string;
  label: string;
  attention: boolean;
  /** One with the id of an Invoice, or of an import, opens it in the window. */
  rows: { title: string; detail: string; amount: string; tag?: string; invoice?: string; import?: string }[];
  /** The Invoices from which the sums were counted. */
  basis: { invoice: string; number: string; partner: string; amount: string }[];
  more: string;
  view: InvoicesView;
}

interface Sums {
  /** In grosze, as every amount of a report. */
  net: number;
  vat: number;
  gross: number;
}
type Direction = "sales" | "cost";
/** What was to look into, as it was then. */
export interface SaidFinding {
  said: Both<{ title: string; tag: string; detail: string; amount: string }>;
  invoice?: string;
}
/** One company in one month, as it was when the report was made. The same in both languages, so the page draws an old one in the language of the reader. */
export interface MonthReportData {
  company: string;
  /** YYYY-MM */
  month: string;
  totals: ({ direction: Direction; invoices: number } & Sums)[];
  categories: ({ name: Both; invoices: number } & Sums)[];
  rates: ({ direction: Direction; name: Both } & Sums)[];
  findings: SaidFinding[];
  /** A value that was not read is null. One that is not counted is in no sum. */
  invoices: { id: string; number: string; partner: string; direction: Direction; issuedOn: string | null; gross: number | null; currency: string; counted: boolean; about: Both }[];
  /** How many are in no sum until a person fills in what was not read. */
  waiting: number;
  /** How many of these may be of another month, because their date was not read. */
  undated: number;
  /** How many are rejected or out of scope. */
  uncounted: number;
  view: InvoicesView;
}

/** A letter to a company, as it was in one state: a draft of the agent, edited by a person, or sent. */
export interface CompanyMessageData {
  company: string;
  to: string;
  /** Of the letter, not of the reader. */
  language: Language;
  subject: string;
  /** Plain text, also typed by a person. */
  body: string;
  about: SaidFinding[];
  edited: boolean;
  /** The sending is simulated. */
  sentAt: string | null;
  view: InvoicesView;
}

/** A map in which the user picks a plot; without `at` it shows the whole country. */
export interface MapData {
  label: string;
  at: [number, number] | null;
  zoom: number;
}

/** A result as it is now beside its last saved version. */
export interface ArtifactCompared {
  /** Null when it was never saved. */
  version: number | null;
  same: boolean;
}

/** The cards whose data is a lasting result. The page of an Artifact draws them as the chat does, and builds and texts as their window does. */
export const ARTIFACT_KINDS = ["pcBuilds", "text", "parcel", "monthReport", "companyMessage"] as const satisfies (keyof HubData)[];
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];
export const kindNames = (say: Say): Record<ArtifactKind, string> => ({ pcBuilds: say("Zestawy", "Builds"), text: say("Tekst", "Text"), parcel: say("Projekt", "Project"), monthReport: say("Raport", "Report"), companyMessage: say("Wiadomość", "Message") });
/** The cards of each agent that go back to it with the next message, because it keeps no conversation. The last one counts. */
export const cardsOf = {
  northdesk: [], "pc-builder": ["pcBuilds"], parcel: ["parcel"], writing: ["text"], invoices: ["invoices", "monthReport", "companyMessage"],
} as const satisfies Record<AgentId, readonly (keyof HubData)[]>;
export type CardKind = (typeof cardsOf)[AgentId][number];
/** Results that stay with their agent, which has only the current one. The key leads to it, and a version is only the time of a change. */
export const linkTo: { [K in ArtifactKind]?: (key: string) => HubData[K] } = { parcel: (parcelId) => ({ parcelId }) };
/** Says that the card of this kind in the same answer is an Artifact. */
export interface ArtifactData {
  kind: ArtifactKind;
  key: string;
  name: string;
  /** Known from the moment when the whole answer is saved. */
  id?: string;
  version?: number;
}
/** What the page gets after it saved a result made in the window. */
export interface ArtifactSaved {
  id: string;
  name: string;
  version: number;
  /** False when nothing has changed since this version. */
  added: boolean;
}
export interface ArtifactRow {
  id: string;
  agentId: AgentId;
  kind: ArtifactKind;
  name: string;
  /** The number of the last version, which is also how many there are. */
  version: number;
  updatedAt: string;
}
export interface ArtifactView extends ArtifactRow {
  /** The newest first. The conversation is null when there was none. */
  versions: { version: number; createdAt: string; conversation: { id: string; title: string } | "deleted" | null }[];
}
export interface ArtifactVersion {
  version: number;
  createdAt: string;
  content: unknown;
  /** Only for a text. Null when its conversation is gone. */
  before?: TextBefore | null;
}

export type HubData = {
  route: RouteDecision;
  status: { text: string };
  pcBuilds: PcBuildsData;
  /** With only the number when the user goes on from an Artifact: the agent has the current figures. */
  parcel: Pick<ParcelData, "parcelId"> & Partial<ParcelData>;
  map: MapData;
  text: TextData;
  invoices: InvoicesData;
  monthReport: MonthReportData;
  companyMessage: CompanyMessageData;
  artifact: ArtifactData;
  problem: { text: string };
  choices: { label: string; send: string; agentId?: AgentId }[];
  /** Only in a message of a person, like the act. */
  files: FileRef[];
  act: CardAct;
};
export type HubMessage = UIMessage<HubMetadata, HubData>;
export type HubWriter = UIMessageStreamWriter<HubMessage>;

/** One matter from the user's message, for one agent. */
export interface Matter {
  route: RouteDecision;
  /** The agent's part of the message; missing when it gets the whole message. */
  text?: string;
}

/** What an open page gets: the whole conversation at first and after every change of a task, and single answers while they grow. */
export interface TaskView {
  id: string;
  messageId: string;
  agentId: AgentId | "hub";
  waiting: boolean;
  note: string;
}
export type TalkEvent = { type: "state"; messages: HubMessage[]; tasks: TaskView[] } | { type: "answer"; message: HubMessage; task: TaskView };

export interface TurnContext {
  agentId?: AgentId;
  pcVariant?: string;
  parcelVariant?: number;
  /** The editor of a plot is open next to the conversation. */
  parcelOpen?: boolean;
  /** The project that the page of the app shows, when the message is about it. */
  plot?: string;
}

/** The agents that know a part of a Trail. */
export const TRAIL_AGENTS = ["northdesk", "invoices"] as const satisfies AgentId[];
export type TrailAgent = (typeof TRAIL_AGENTS)[number];
/** In złoty, as every amount of Northdesk. */
export type TrailOrder = OrderState;
/** The invoices agent has it now like this. Amounts are in grosze. A value that was not read is null, or an empty text. */
export interface TrailInvoice {
  id: string;
  /** In whose books it is. */
  company: string;
  direction: Direction;
  state: "to_check" | "approved" | "rejected";
  number: string;
  seller: string;
  buyer: string;
  issuedOn: string | null;
  dueOn: string | null;
  paidOn: string | null;
  currency: string;
  net: number | null;
  vat: number | null;
  gross: number | null;
  lines: { name: string; quantity: number; unit: string; unitPrice: number; net: number }[];
  /** From the oldest. */
  decisions: { before: TrailInvoice["state"]; after: TrailInvoice["state"]; by: string | null; at: string }[];
  /** The open ones. */
  findings: SaidFinding[];
  /** Those of them that would go if it were paid today. */
  ifPaid: SaidFinding[];
  view: InvoicesView;
}
/** The newest version of an Artifact that has an Invoice of the Trail. */
export type TrailArtifact = {
  id: string;
  version: number;
  /** The number of the last version, which may no longer have the Invoice. */
  last: number;
  /** The other versions that have it, from the newest. */
  others: number[];
  createdAt: string;
} & ({ kind: "monthReport"; content: MonthReportData } | { kind: "companyMessage"; content: CompanyMessageData });
export interface TrailRequest {
  text: string;
  at: string;
  conversation: { id: string; title: string };
}
/** What Northdesk and the person's own conversations know of the order. */
export interface TrailOfOrder {
  /** Null when the person did not ask for the order here, or has deleted the conversation. */
  request: TrailRequest | null;
  /** `chat`: as the conversation has it, because Northdesk did not give it. */
  placed: { from: "agent" | "chat"; now: TrailOrder } | null;
}
export interface TrailOfInvoices {
  invoices: TrailInvoice[];
  artifacts: TrailArtifact[];
}
/** What the hub found about one matter. Nothing of it is stored. A part that was not asked for is missing. */
export type Trail = { order: string | null; silent: TrailAgent[] } & Partial<TrailOfOrder & TrailOfInvoices>;

/** The person for whom the hub works, with the headers that tell it to an agent. */
export interface Acting {
  id: string;
  role: Role;
  headers: Record<string, string>;
}

/** Who can use a skill. */
export type SkillOwner = AgentId | "hub";
/** An instruction that the user keeps in the hub for the agents. */
export interface Skill {
  id: string;
  version: number;
  name: string;
  /** When to use it; the agent reads this too. */
  description: string;
  content: string;
}
export interface SkillRow extends Omit<Skill, "content"> {
  enabled: boolean;
  agents: SkillOwner[];
  updatedAt: string;
  /** Works in everyone's conversations. Otherwise only in those of the person who wrote it. */
  shared: boolean;
  /** Written by the person who is asking. */
  mine: boolean;
}
export interface SkillVersion extends Omit<Skill, "id"> {
  note: string;
  createdAt: string;
  /** Answers that were given with this version, and those of them that the user marked as bad. */
  used: number;
  bad: number;
}
export interface SkillView extends SkillRow {
  content: string;
  versions: SkillVersion[];
}

export interface RunStep {
  title: string;
  detail?: string;
  tone?: "ok" | "error" | "denied";
  /** Ids of graph nodes in the order in which the data visits them. */
  path: string[];
  ms?: number | null;
}

export type RunStatus = "queued" | "running" | "waiting" | "ok" | "error" | "aborted" | "interrupted";
/** A task that waits for the user's confirmation is not active: it holds no place in the queue. */
export const ACTIVE = ["queued", "running"] as const satisfies RunStatus[];
export const isActive = (status: RunStatus) => (ACTIVE as readonly RunStatus[]).includes(status);
export interface RunRecord {
  id: string;
  conversationId: string;
  /** The answer that this task writes. Missing in runs saved before the task log. */
  messageId?: string;
  /** In which the user reads the hub. The steps and messages of the task are written in it. Missing in runs from before the choice. */
  language?: Language;
  /** What the page showed when the user wrote. */
  context?: TurnContext;
  /** The task carries the user's decision on a card in an answer that already exists. */
  decides?: boolean;
  agentId: AgentId | "hub";
  /** Null until the hub has chosen an agent. */
  route: RouteDecision | null;
  status: RunStatus;
  /** When the task was accepted. */
  startedAt: string;
  /** When its work ended. Missing while it lasts, and in runs from before the monitoring. */
  endedAt?: string;
  /** The choice of the agent and the work, without the time in the queue. */
  ms: number;
  steps: RunStep[];
  /** The skills that the agent got. */
  skills?: Pick<Skill, "id" | "version" | "name">[];
  /** What the user asked for. Missing in runs saved before the task log. */
  request?: string;
  /** The beginning of the answer shown in the chat. */
  result?: string;
  /** The number or id that the agent gave to what it made, such as OR-QZC2VU. */
  ref?: string;
  error?: string;
  /** The user's own mark of the answer. */
  mark?: "good" | "bad";
  /** What the user said about an answer marked as bad. */
  review?: Review;
}
export interface Review {
  reason?: string;
  /** Set when someone else should have answered. */
  rightAgent?: AgentId | "hub";
  /** When a test case was made from it. */
  caseAt?: string;
}

/** What the hub does right now. */
export interface HubLoad {
  redis: boolean;
  worker: boolean;
  places: Record<"agents" | "hub", { taken: number; of: number }>;
  tasks: { agentId: AgentId | "hub"; status: RunStatus; count: number; oldest: string }[];
}
/** The times are null when no task has one. */
export interface AgentHealth {
  agentId: AgentId | "hub";
  tasks: number;
  failed: number;
  stopped: number;
  interrupted: number;
  typicalMs: number | null;
  worstMs: number | null;
  typicalWaitMs: number | null;
  worstWaitMs: number | null;
}
export interface HubHistory {
  from: string;
  agents: AgentHealth[];
  choices: { by: RouteDecision["by"]; count: number }[];
  days: { day: string; tasks: number; failed: number }[];
}

export interface GraphStep {
  title: string;
  detail?: string;
  tone?: RunStep["tone"];
  ms?: number | null;
  hops: GraphHop[];
  input?: unknown;
  output?: unknown;
  error?: string;
}
export interface GraphSource {
  group: string;
  items: { value: string; label: string; at?: string }[];
}
export interface GraphView {
  graph: AgentGraph;
  sources: GraphSource[];
  /** The source that the steps come from; empty when there is none. */
  source: string;
  steps: GraphStep[];
  note?: string;
}

export interface EvalView {
  source: string;
  title: string;
  meta?: string;
  rows?: { subject: string; passed: number; total: number; note?: string }[];
  /** Each row is one run of the whole set, from the newest, and not one case of it. */
  runs?: boolean;
  markdown?: string;
  missing?: string;
}

export interface AgentStatus {
  up: boolean;
  modelReady: boolean;
  /** The agent accepts skills from the hub. */
  skills?: boolean;
  /** The agent reads what its buttons add to a message. */
  acts?: boolean;
  /** Missing in an agent that takes no files. */
  files?: TakenFiles;
  model?: string;
  message?: string;
}

export interface Turn {
  runId: string;
  conversationId: string;
  /** Only this agent's thread: what the user sent to it and what it answered. */
  thread: HubMessage[];
  /** Empty when the message has only files. */
  text: string;
  files: FileRef[];
  act?: CardAct["data"];
  context: TurnContext;
  skills: Skill[];
  who: Acting;
  writer: HubWriter;
  step: (step: RunStep) => void;
  signal: AbortSignal;
}

export interface AgentAdapter {
  id: AgentId;
  url: () => string;
  /** What it does for the user. The hub says it when asked about its services. */
  offers: Both;
  /** The router reads it. */
  description: string;
  examples: Both<string[]>;
  notFor: string[];
  status: (who: Acting) => Promise<AgentStatus>;
  run: (turn: Turn) => Promise<void>;
  /** A result with a lasting key, as the agent has it now for this person. Missing in an agent that makes none in its panel. */
  result?: (kind: ArtifactKind, key: string, who: Acting) => Promise<{ name: string; content: unknown }>;
  /** Passes a file of a message on, as it comes. Gives the agent's number of it. */
  takeFile?: (name: string, content: ReadableStream<Uint8Array>, who: Acting, signal: AbortSignal) => Promise<string>;
  evals: (who: Acting) => Promise<EvalView[]>;
}

/** What became of an order that the customer confirmed in this answer. Writing the answer again would hide it, or send the order twice when its outcome is unknown. */
export const confirmedOrder = (message: HubMessage): "sent" | "unknown" | null => {
  const states = message.parts.flatMap((p) => ("approval" in p && p.approval?.approved === true && !p.approval.isAutomatic ? [p.state] : []));
  return states.includes("approval-responded") ? "unknown" : states.includes("output-available") ? "sent" : null;
};
