import { say } from "language";
import { z } from "zod";
import { after } from "../core/page.ts";

// Only one kind exists; a client may still name it.
const kind = z.literal("customer_chat").default("customer_chat");
const outcome = z.enum(["kept", "broken", "not_applicable"]);
const text = (max: number) => z.string().trim().min(1).max(max);
// The panel clears a rule's examples by sending both as empty strings.
const examples = z
  .object({ kept: z.string().trim().max(2000), broken: z.string().trim().max(2000) })
  .refine((value) => (value.kept === "") === (value.broken === ""), {
    error: () => say("Podaj oba przykłady albo żaden", "Give both examples or neither"),
  });

export const createBody = z.object({
  kind,
  title: text(120),
  statement: text(1000),
  question: text(3000),
  examples: examples.optional(),
});
export const updateBody = z
  .object({
    title: text(120),
    statement: text(1000),
    question: text(3000),
    examples: examples.nullable(),
    status: z.enum(["draft", "active", "disabled"]),
  })
  .partial();
export const evaluateBody = z.object({ provider: z.string().trim().min(1).optional() }).prefault({});
export const labelBody = z.object({ ruleId: z.string().min(1), label: outcome.nullable() });
export const markBody = z.object({
  value: z.enum(["good", "bad"]).nullable(),
  note: z.string().trim().max(1000).optional(),
});
export const conversationsQuery = z.object({ after, source: z.enum(["chat", "sample"]).optional() });
export const suggestBody = z.object({ kind: kind.optional() }).prefault({});

export type ConversationsQuery = z.infer<typeof conversationsQuery>;
export type CreateBody = z.infer<typeof createBody>;
export type UpdateBody = z.infer<typeof updateBody>;
export type EvaluateBody = z.infer<typeof evaluateBody>;
export type LabelBody = z.infer<typeof labelBody>;
export type MarkBody = z.infer<typeof markBody>;
