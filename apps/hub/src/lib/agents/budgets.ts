import { say } from "language";
import type { Trial } from "pc-drawing";
import { z } from "zod";
import { config } from "../config";
import { type Acting, agentNames } from "../contract";
import { askAgent } from "../http";
import { inTime, pcLine } from "./protocol";

const ANSWER_MS = 10_000;
const text = z.string();
const place = z.number().int().min(0);
const trial = z.object({
  name: text, from: text, start: place,
  steps: z.array(z.object({ budget: z.number().int(), label: text, title: text, detail: text, build: place.nullable(), offered: z.boolean() })).min(1),
  better: z.object({ build: place, title: text, detail: text }).nullable(),
  builds: z.array(z.object({ total: text, lines: z.array(pcLine), ok: z.boolean(), verdict: text, checks: z.array(z.object({ title: text, detail: text })), changed: z.array(text), gains: z.array(text), losses: z.array(text), seen: text })),
}).refine(({ start, steps, better, builds }) => start < steps.length && [...steps, ...(better ? [better] : [])].every(({ build }) => build === null || build < builds.length)) satisfies z.ZodType<Trial>;

export function budgetsFor(asked: { last: object; name: string }, { headers }: Acting): Promise<Trial> {
  const name = agentNames(say)["pc-builder"];
  return inTime(name, ANSWER_MS, (signal) => askAgent(`${config.pcBuilder()}/api/agent/budgets`, name, trial, { body: asked, headers, signal }));
}
