import { createHash } from "node:crypto";
import { z } from "zod";
import { applyChanges } from "../../../shared/changes.ts";
import { MAX_TEXT_LENGTH } from "../../../shared/types.ts";

const text = z.string().max(MAX_TEXT_LENGTH * 2);
const fix = z.object({ before: text, after: text, reason: z.string(), blocked: z.string(), left: z.boolean().optional() });
const place = z.number().int().nonnegative();

/** A correction as its card keeps it. `at` has the place of each change in the text before, and `id` names exactly this state. */
const corrected = z.object({
  title: z.string(),
  result: text,
  notes: z.string(),
  changes: z.array(fix).max(MAX_TEXT_LENGTH),
  source: z.object({ id: z.string(), text: z.string().max(MAX_TEXT_LENGTH), at: z.array(place) }),
});
export type Corrected = z.infer<typeof corrected>;
export type Fix = Corrected["changes"][number];

/** A click on the card: the changes, by their number, that the person does not want. */
const choice = z.strictObject({ of: z.string().max(64), left: z.array(place).max(MAX_TEXT_LENGTH) });

const idOf = (source: string, at: number[], changes: Fix[]) =>
  createHash("sha256").update(JSON.stringify([source, at, changes.map(({ before, after, blocked, left }) => [before, after, !!blocked, !!left])])).digest("hex").slice(0, 16);

export function withFixes(source: string, at: number[], changes: Fix[]): Pick<Corrected, "result" | "changes" | "source"> {
  const placed = changes.map(({ before, after }, i) => ({ start: at[i]!, end: at[i]! + before.length, after }));
  return {
    result: applyChanges(source, placed.filter((_, i) => !changes[i]!.blocked && !changes[i]!.left)),
    changes,
    source: { id: idOf(source, at, changes), text: source, at },
  };
}

/** Null when the click does not fit the last card. */
export function withChoice(last: unknown, act: unknown): Corrected | null {
  const [card, chosen] = [corrected.safeParse(last), choice.safeParse(act)];
  if (!card.success || !chosen.success) return null;
  const { title, notes, result, changes, source: { text: source, at } } = card.data;
  const left = new Set(chosen.data.left);
  const inOrder = at.length === changes.length && changes.every(({ before }, i) => source.startsWith(before, at[i]) && (i === 0 || at[i]! >= at[i - 1]! + changes[i - 1]!.before.length));
  if (!inOrder) return null;
  const now = withFixes(source, at, changes);
  if (now.source.id !== chosen.data.of || now.result !== result) return null;
  if (left.size !== chosen.data.left.length || [...left].some((i) => !changes[i] || changes[i].blocked)) return null;
  return { title, notes, ...withFixes(source, at, changes.map(({ left: _, ...change }, i) => (left.has(i) ? { ...change, left: true } : change))) };
}
