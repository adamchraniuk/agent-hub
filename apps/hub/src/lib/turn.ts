import { createUIMessageStream, type UIMessageChunk } from "ai";
import { z } from "zod";
import { agentById, statusOf } from "./agents/registry";
import { type Acting, AGENT_IDS, AGENT_NAMES, type HubMessage, type RunRecord, type RunStatus, type RunStep, type Skill, type SkillOwner } from "./contract";
import { AgentProblem } from "./http";
import { type HubTurn, hubTurn } from "./hub";
import { interruptedText, SHUTDOWN } from "./queue/words";
import type { HubStore } from "./store/db";
import { MAX_ACTIVE } from "./store/skills";
import { textOf, threadOf, untilQuestion } from "./stream/thread";
import { writeStatus, writeText } from "./stream/write";

export const MAX_TEXT = 4000;
const MAX_RESULT = 600;

export const chatRequest = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().min(1, "Wiadomość jest pusta.").max(MAX_TEXT, `Wiadomość może mieć najwyżej ${MAX_TEXT} znaków.`),
  context: z.object({ agentId: z.enum(AGENT_IDS).optional(), pcVariant: z.string().max(80).optional(), parcelVariant: z.number().int().min(0).max(10).optional() }).default({}),
});

/** The agent's own number of what it made, so that the log points to it instead of copying it. */
export function agentRef(message: HubMessage): string | undefined {
  for (const part of message.parts.toReversed()) {
    if (part.type === "data-parcel") return part.data.parcelId;
    if (part.type.startsWith("tool-") && "output" in part) {
      const id = (part.output as { request?: { id?: unknown } } | undefined)?.request?.id;
      if (typeof id === "string") return id;
    }
  }
}
const waits = (message: HubMessage) => message.parts.some((p) => "state" in p && p.state === "approval-requested" && !p.approval.isAutomatic);

export interface TurnInput {
  /** Already assigned: its route says who answers. */
  run: RunRecord;
  messages: HubMessage[];
  /** Asked for only when the work begins, because the permission it brings is short-lived. */
  person: (owner: string) => Promise<Acting>;
  /** The hub answers with this instead of the agent. */
  refusal?: string;
  /** What the hub needs for its own answers. */
  hub?: Partial<Pick<HubTurn, "stop" | "start" | "call">>;
}

/** One answer, from the chosen agent to the saved result. It runs in the worker, not in the page's request. */
export function turnStream({ run, messages, person, refusal, hub }: TurnInput, signal: AbortSignal, store: HubStore): ReadableStream<UIMessageChunk> {
  const { conversationId, agentId, context = {} } = run;
  const decision = run.route!;
  const saved = messages.find((m) => m.id === run.messageId)!;
  const meta = { ...saved.metadata, agentId, runId: run.id };
  const started = performance.now();
  const steps: RunStep[] = [];
  let skills: Skill[] = [];
  let end: { status: RunStatus; error?: string } = { status: "ok" };
  const usable = (agent: SkillOwner, who: Acting) => {
    const { chosen, left } = store.skills.for(agent, who.id);
    if (left.length) steps.push({ title: "Za dużo skilli", detail: `Agent przyjmuje najwyżej ${MAX_ACTIVE}. Pominięte: ${left.map((s) => s.name).join(", ")}.`, path: [] });
    return chosen;
  };

  return createUIMessageStream<HubMessage>({
    originalMessages: [saved],
    async execute({ writer }) {
      const finish = (status: RunStatus, error?: string) => {
        end = { status, error };
        writer.write({ type: "finish" });
      };
      try {
        writer.write({ type: "start", messageId: saved.id, messageMetadata: meta });
        if (!run.decides) writer.write({ type: "data-route", data: decision });
        if (refusal) {
          writeText(writer, refusal);
          writer.write({ type: "data-choices", data: [{ label: "Wyślij ponownie", send: run.request ?? "" }] });
          return finish("ok");
        }
        if (agentId === "hub" && decision.decision === "clarify") {
          writeText(writer, decision.question!);
          return finish("ok");
        }
        const owner = store.ownerOf(conversationId);
        if (!owner) throw new AgentProblem("Ta rozmowa nie ma właściciela. Zacznij nową.");
        const who = await person(owner);
        // The guest has signed in since then, so the conversation is already the account's.
        if (who.id !== owner) store.adopt({ id: who.id, role: who.role, guests: [owner] });
        if (agentId === "hub") {
          const { asked } = saved.metadata ?? {};
          const question = untilQuestion(messages, saved.id);
          const mine = asked ? [...question.slice(0, -1), { ...question.at(-1)!, parts: [{ type: "text" as const, text: asked }] }] : question;
          skills = usable("hub", who);
          await hubTurn({ run, who, skills, messages: mine, store, writer, signal, step: (step) => void steps.push(step), stop: async () => false, start: async () => {}, ...hub });
        } else {
          writeStatus(writer, `${AGENT_NAMES[agentId]}: agent pracuje.`);
          const agent = agentById(agentId);
          skills = usable(agentId, who);
          if (skills.length) {
            const { up, skills: accepts } = await statusOf(agent, who);
            if (up && !accepts) steps.push({ title: "Agent nie przyjmuje skilli", detail: "Odpowiada bez nich, bo działa w starszej wersji albo ma je wyłączone.", path: [] });
            if (!accepts) skills = [];
          }
          const thread = threadOf(messages, agentId, saved.id);
          await agent.run({ conversationId, thread, text: textOf(thread.findLast((m) => m.role === "user")), context, skills, who, writer, signal, step: (step) => void steps.push(step) });
        }
        finish("ok");
      } catch (error) {
        if (signal.aborted && signal.reason !== SHUTDOWN) {
          writer.write({ type: "message-metadata", messageMetadata: { ...meta, stopped: true } });
          return finish("aborted");
        }
        const lost = signal.aborted;
        if (!lost && !(error instanceof AgentProblem)) console.error("Turn failed:", error instanceof z.ZodError ? "unexpected data" : error);
        const shown = lost ? interruptedText(!!run.decides) : error instanceof AgentProblem ? error.message : "Coś poszło nie tak w hubie. Spróbuj ponownie.";
        writer.write({ type: "data-problem", data: { text: shown } });
        finish(lost ? "interrupted" : "error", shown);
      }
    },
    onEnd({ responseMessage }) {
      store.saveMessage(conversationId, responseMessage);
      store.saveRun({
        ...run, ...end, status: end.status === "ok" && waits(responseMessage) ? "waiting" : end.status, steps, ...(skills.length && { skills: skills.map(({ id, version, name }) => ({ id, version, name })) }), ms: Math.round(performance.now() - started) + decision.ms,
        result: textOf(responseMessage).slice(0, MAX_RESULT) || undefined, ref: agentRef(responseMessage),
      });
    },
  });
}
