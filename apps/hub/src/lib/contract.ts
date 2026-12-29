import type { UIMessage, UIMessageStreamWriter } from "ai";
import type { Role } from "auth-client";

export const AGENT_IDS = ["northdesk", "pc-builder", "parcel", "writing"] as const;
export type AgentId = (typeof AGENT_IDS)[number];
export const AGENT_NAMES: Record<AgentId | "hub", string> = { northdesk: "Zamówienia z hurtowni", "pc-builder": "Składanie komputera", parcel: "Działki", writing: "Tłumaczenie i korekta", hub: "Hub" };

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
};

/** The agent keeps no conversation: it gets all of this back with the next message, and the hub draws only `cards`. */
export interface PcBuildsData {
  summary?: string;
  /** Missing in answers saved before the agent sent ready cards. */
  cards?: {
    name: string;
    total: string;
    budget: string;
    lines: { kind: string; name: string; reason: string; price: string }[];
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
  changes: { before: string; after: string; reason: string; blocked: string }[];
  notes: string;
  /** What the source has and the result lost. */
  warnings: string[];
}

export interface ParcelData {
  parcelId: string;
  area: number;
  zone: string | null;
  variants: number;
  zoningRead: boolean;
  zoningConfirmed: boolean;
}

/** A map in which the user picks a plot; without `at` it shows the whole country. */
export interface MapData {
  label: string;
  at: [number, number] | null;
  zoom: number;
}

export type HubData = {
  route: RouteDecision;
  status: { text: string };
  pcBuilds: PcBuildsData;
  parcel: ParcelData;
  map: MapData;
  text: TextData;
  problem: { text: string };
  choices: { label: string; send: string; agentId?: AgentId }[];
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
}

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
  /** What the page showed when the user wrote. */
  context?: TurnContext;
  /** The task carries the user's decision on a card in an answer that already exists. */
  decides?: boolean;
  agentId: AgentId | "hub";
  /** Null until the hub has chosen an agent. */
  route: RouteDecision | null;
  status: RunStatus;
  startedAt: string;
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

export interface GraphNode {
  id: string;
  label: string;
  sub?: string;
  kind: "actor" | "ui" | "route" | "agent" | "model" | "tool" | "state" | "storage" | "outside";
  /** Centre of the box. */
  x: number;
  y: number;
  what?: string;
  code?: string[];
  /** What the agent's model reads about this tool. */
  modelText?: string;
  needsApproval?: boolean;
}
export interface GraphEdge {
  from: string;
  to: string;
  label?: string;
  /** Used only in some cases. */
  secondary?: boolean;
  /** The height at which the link crosses a column of boxes, so that it does not run behind them. */
  via?: number;
}
export interface AgentGraph {
  width: number;
  height: number;
  groups: { id: string; label: string; x: number; y: number; width: number; height: number }[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}
export interface GraphStep {
  title: string;
  detail?: string;
  tone?: RunStep["tone"];
  ms?: number | null;
  hops: { from: string; to: string }[];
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
  markdown?: string;
  missing?: string;
}

export interface AgentStatus {
  up: boolean;
  modelReady: boolean;
  /** The agent accepts skills from the hub. */
  skills?: boolean;
  model?: string;
  message?: string;
}

export interface Turn {
  conversationId: string;
  /** Only this agent's thread: what the user sent to it and what it answered. */
  thread: HubMessage[];
  text: string;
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
  /** What it does for the user, in Polish. The hub says it when asked about its services. */
  offers: string;
  /** The router reads it. */
  description: string;
  examples: string[];
  notFor: string[];
  status: (who: Acting) => Promise<AgentStatus>;
  run: (turn: Turn) => Promise<void>;
  evals: (who: Acting) => Promise<EvalView[]>;
}
