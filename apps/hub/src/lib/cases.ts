import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { say } from "language";
import { config } from "./config";
import type { AgentId, HubMessage, RunRecord } from "./contract";
import { Conflict } from "./respond";
import { activeAgent, actOf, filesOf, lastCard, textOf, threadOf, untilQuestion } from "./stream/thread";

/** The same shape as `src/lib/router/cases.json`, so `bun run eval` runs these too. */
export interface RouterCase { id: string; kind: "yours"; text: string; active: AgentId | null; expected: AgentId | "hub" }
export interface AgentCase {
  id: string;
  date: string;
  text: string;
  /** What the user and the agent wrote before. */
  before: { role: string; text: string }[];
  /** Goes to `POST /api/agent/chat` together with `text`. */
  last: unknown;
  selected?: string | number;
  open?: string;
  wrong: string;
  answer: string;
}

const folder = () => config.cases();
type CaseFile = AgentId | "hub" | "router";
export const casesFile = (name: CaseFile) => join(/* turbopackIgnore: true */ folder(), `${name}.json`);

export function savedCases<T>(name: CaseFile): T[] {
  try {
    return JSON.parse(readFileSync(casesFile(name), "utf8")) as T[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function caseFrom(run: RunRecord, messages: HubMessage[]): { name: CaseFile; value: RouterCase | AgentCase } {
  const question = untilQuestion(messages, run.messageId!);
  if (filesOf(question.at(-1)).length) throw new Conflict(say("Z tej odpowiedzi nie powstanie przypadek, bo hub nie ma plików z wiadomości.", "No case can be made from this answer, because the hub does not have the files of the message."));
  if (actOf(question.at(-1))) throw new Conflict(say("Z tej odpowiedzi nie powstanie przypadek, bo to praca przycisku, a nie modelu.", "No case can be made from this answer, because a button made it and not a model."));
  const text = messages.find((m) => m.id === run.messageId)?.metadata?.asked ?? textOf(question.at(-1));
  const { rightAgent, reason = "" } = run.review ?? {};
  if (rightAgent) return { name: "router", value: { id: run.id, kind: "yours", text, active: activeAgent(question), expected: rightAgent } };
  const thread = run.agentId === "hub" ? question : threadOf(messages, run.agentId, run.messageId).slice(0, -1);
  const before = thread.at(-1)?.role === "user" ? thread.slice(0, -1) : thread;
  const { pcVariant, parcelVariant, plot } = run.context ?? {};
  return { name: run.agentId, value: {
    id: run.id, date: run.startedAt.slice(0, 10), text, before: before.map((m) => ({ role: m.role, text: textOf(m) })),
    last: run.agentId === "hub" ? null : (lastCard(before, run.agentId)?.data ?? null),
    ...(run.agentId === "pc-builder" && { selected: pcVariant }), ...(run.agentId === "parcel" && { selected: parcelVariant, open: plot }),
    wrong: reason, answer: run.result ?? run.error ?? "",
  } };
}

/** One case for one answer: a second click replaces it. */
export function saveCase({ name, value }: ReturnType<typeof caseFrom>): string {
  const file = casesFile(name);
  const all = [...savedCases<{ id: string }>(name).filter((c) => c.id !== value.id), value];
  mkdirSync(folder(), { recursive: true });
  writeFileSync(`${file}.new`, `${JSON.stringify(all, null, 2)}\n`);
  renameSync(`${file}.new`, file);
  return file;
}
