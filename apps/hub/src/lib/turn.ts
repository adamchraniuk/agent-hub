import { createUIMessageStream, type UIMessageChunk } from "ai";
import { say } from "language";
import { asUsage } from "model-usage";
import { z } from "zod";
import { agentById, statusOf } from "./agents/registry";
import { APP_IDS } from "./apps";
import { type Acting, AGENT_IDS, agentNames, confirmedOrder, type HubMessage, PLOT_ID, type RunRecord, type RunStatus, type RunStep, type Skill, type SkillOwner } from "./contract";
import { AgentProblem, NothingSent } from "./http";
import { type HubTurn, hubTurn } from "./hub";
import { interruptedText, maybeSentText, SHUTDOWN, timeUpText } from "./queue/words";
import type { HubStore } from "./store/db";
import { MAX_ACTIVE } from "./store/skills";
import { actOf, filesOf, textOf, threadOf, untilQuestion } from "./stream/thread";
import { writeStatus, writeText } from "./stream/write";

export const MAX_TEXT = 4000;
const MAX_FILES = 20;
const MAX_ACT = 4000;
const MAX_RESULT = 600;
const LIMIT_MS = 20 * 60_000;

export const chatRequest = z.object({
  id: z.string().min(1).max(80),
  text: z.string().trim().max(MAX_TEXT, { error: () => say(`Wiadomość może mieć najwyżej ${MAX_TEXT} znaków.`, `A message may have at most ${MAX_TEXT} characters.`) }),
  files: z.array(z.strictObject({ agentId: z.enum(AGENT_IDS), id: z.string().min(1).max(200), name: z.string().min(1).max(255).regex(/^\P{C}+$/u) })).max(MAX_FILES).default([]),
  act: z.strictObject({ agentId: z.enum(AGENT_IDS), data: z.record(z.string(), z.unknown()).refine((data) => JSON.stringify(data).length <= MAX_ACT, { error: () => say("Nieprawidłowe dane.", "Invalid data.") }) }).optional(),
  app: z.enum(APP_IDS).optional(),
  context: z.object({ agentId: z.enum(AGENT_IDS).optional(), pcVariant: z.string().max(80).optional(), parcelVariant: z.number().int().min(0).max(10).optional(), parcelOpen: z.boolean().optional(), plot: z.string().regex(PLOT_ID).optional() }).default({}),
}).refine(({ text, files }) => text || files.length, { error: () => say("Wiadomość jest pusta.", "The message is empty.") })
  .refine(({ files }) => new Set(files.map(({ agentId }) => agentId)).size <= 1, { error: () => say("Pliki dla różnych agentów wyślij w osobnych wiadomościach.", "Send files for different agents in separate messages.") })
  .refine(({ text, files, act }) => !act || (text && !files.length), { error: () => say("Nieprawidłowe dane.", "Invalid data.") });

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
  /** Longer work is broken off, so that an agent that never ends does not hold a place in the queue. */
  limitMs?: number;
}

/** One answer, from the chosen agent to the saved result. It runs in the worker, not in the page's request. */
export function turnStream({ run, messages, person, refusal, hub, limitMs = LIMIT_MS }: TurnInput, stop: AbortSignal, store: HubStore): ReadableStream<UIMessageChunk> {
  const { conversationId, agentId, context = {} } = run;
  const decision = run.route!;
  const saved = messages.find((m) => m.id === run.messageId)!;
  const meta = { ...saved.metadata, agentId, runId: run.id };
  const started = performance.now();
  const steps: RunStep[] = [];
  let skills: Skill[] = [];
  let end: { status: RunStatus; error?: string } = { status: "ok" };
  const usable = async (agent: SkillOwner, who: Acting) => {
    const { chosen, left } = await store.skills.for(agent, who.id);
    if (left.length) steps.push({ title: say("Za dużo skilli", "Too many skills"), detail: `${say(`Agent przyjmuje najwyżej ${MAX_ACTIVE}. Pominięte`, `The agent takes at most ${MAX_ACTIVE}. Left out`)}: ${left.map((s) => s.name).join(", ")}.`, path: [] });
    return chosen;
  };

  return createUIMessageStream<HubMessage>({
    originalMessages: [saved],
    async execute({ writer }) {
      const limit = AbortSignal.timeout(limitMs);
      const signal = AbortSignal.any([stop, limit]);
      const finish = (status: RunStatus, error?: string) => {
        end = { status, error };
        writer.write({ type: "finish" });
      };
      try {
        writer.write({ type: "start", messageId: saved.id, messageMetadata: meta });
        if (!run.decides) writer.write({ type: "data-route", data: decision });
        if (refusal) {
          writeText(writer, refusal);
          // The words alone would be another message.
          const asked = untilQuestion(messages, saved.id).at(-1);
          if (!filesOf(asked).length && !actOf(asked)) writer.write({ type: "data-choices", data: [{ label: say("Wyślij ponownie", "Send again"), send: run.request ?? "" }] });
          return finish("ok");
        }
        if (agentId === "hub" && decision.decision === "clarify") {
          writeText(writer, decision.question!);
          return finish("ok");
        }
        const owner = await store.ownerOf(conversationId);
        if (!owner) throw new AgentProblem(say("Ta rozmowa nie ma właściciela. Zacznij nową.", "This conversation has no owner. Start a new one."));
        const who = await person(owner);
        // The guest has signed in since then, so the conversation is already the account's.
        if (who.id !== owner) await store.adopt({ id: who.id, role: who.role, guests: [owner] });
        if (agentId === "hub") {
          const { asked } = saved.metadata ?? {};
          const question = untilQuestion(messages, saved.id);
          const mine = asked ? [...question.slice(0, -1), { ...question.at(-1)!, parts: [{ type: "text" as const, text: asked }] }] : question;
          skills = await usable("hub", who);
          await asUsage({ run: run.id, person: who.id, source: "web" }, () => hubTurn({ run, who, skills, messages: mine, store, writer, signal, step: (step) => void steps.push(step), stop: async () => false, start: async () => {}, ...hub }));
        } else {
          writeStatus(writer, `${agentNames(say)[agentId]}: ${say("agent pracuje.", "the agent is working.")}`);
          const agent = agentById(agentId);
          skills = await usable(agentId, who);
          if (skills.length) {
            const { up, skills: accepts } = await statusOf(agent, who);
            if (up && !accepts) steps.push({ title: say("Agent nie przyjmuje skilli", "The agent takes no skills"), detail: say("Odpowiada bez nich, bo działa w starszej wersji albo ma je wyłączone.", "It answers without them, because it runs in an older version or has them turned off."), path: [] });
            if (!accepts) skills = [];
          }
          const thread = threadOf(messages, agentId, saved.id);
          const question = thread.findLast((m) => m.role === "user");
          const act = actOf(question)?.data;
          if (act) {
            const { up, acts } = await statusOf(agent, who);
            // The words alone would have a model make something else than what the person saw.
            if (!acts) throw new AgentProblem(up ? say("Ten agent działa w starszej wersji i nie zna tego przycisku. Zaktualizuj go albo napisz, co zmienić.", "This agent runs in an older version and does not know this button. Update it, or write what to change.") : say(`Agent „${agentNames(say)[agentId]}” nie odpowiada. Spróbuj ponownie.`, `The agent “${agentNames(say)[agentId]}” does not answer. Try again.`));
          }
          await agent.run({ runId: run.id, conversationId, thread, text: textOf(question), files: filesOf(question), act, context, skills, who, writer, signal, step: (step) => void steps.push(step) });
        }
        finish("ok");
      } catch (error) {
        if (stop.aborted && stop.reason !== SHUTDOWN) {
          writer.write({ type: "message-metadata", messageMetadata: { ...meta, stopped: true } });
          return finish("aborted");
        }
        const lost = stop.aborted;
        const late = !lost && limit.aborted;
        if (!lost && !late && !(error instanceof AgentProblem)) console.error("Turn failed:", error instanceof z.ZodError ? "unexpected data" : error);
        const shown = lost ? interruptedText(!!run.decides) : late ? timeUpText(Math.ceil(limitMs / 60_000), !!run.decides) : error instanceof AgentProblem ? error.message : say("Coś poszło nie tak w hubie. Spróbuj ponownie.", "Something went wrong in the hub. Try again.");
        const unsure = !lost && !late && !(error instanceof NothingSent) && confirmedOrder(saved) === "unknown";
        writer.write({ type: "data-problem", data: { text: unsure ? `${shown} ${maybeSentText()}` : shown } });
        finish(lost ? "interrupted" : "error", shown);
      }
    },
    async onEnd({ responseMessage }) {
      await store.finish({
        ...run, ...end, status: end.status === "ok" && waits(responseMessage) ? "waiting" : end.status, steps, ...(skills.length && { skills: skills.map(({ id, version, name }) => ({ id, version, name })) }), ms: Math.round(performance.now() - started) + decision.ms,
        result: textOf(responseMessage).slice(0, MAX_RESULT) || undefined, ref: agentRef(responseMessage),
      }, responseMessage);
    },
  });
}
