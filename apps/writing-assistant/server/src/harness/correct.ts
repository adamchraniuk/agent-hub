import { generateText, Output, type LanguageModel } from "ai";
import { asUsage } from "model-usage";
import { spoken } from "language";
import { z } from "zod";
import { applyChanges } from "../../../shared/changes.ts";
import type { Change, CorrectResult, Language, TextRequest } from "../../../shared/types.ts";
import { correctionCheck } from "./checks.ts";
import { wordDiff, type Hunk } from "./diff.ts";
import { correctPrompt, type Rules } from "./prompt.ts";
import { sameShape } from "../../../shared/segments.ts";
import { MODEL_TIMEOUT_MS } from "./translate.ts";

const outputSchema = z.object({
  language: z.enum(["pl", "en", "other"]),
  segments: z.array(z.string()),
  changes: z.array(z.object({ before: z.string(), after: z.string(), reason: z.string() })),
  notes: z.string(),
});

type Explanation = z.infer<typeof outputSchema>["changes"][number];

export class SegmentMismatchError extends Error {
  override name = "SegmentMismatchError";
}

export type CorrectOptions = {
  model: LanguageModel;
  rules: Rules;
  request: TextRequest;
  /** The language of the reasons and notes, by default that of the screen. */
  notesIn?: Language;
  timeoutMs?: number;
  /** Ends the work earlier, for example when the user stops it. */
  signal?: AbortSignal;
};

export async function correct({ model, rules, request, notesIn = spoken(), timeoutMs, signal }: CorrectOptions): Promise<CorrectResult> {
  const timeout = AbortSignal.timeout(timeoutMs ?? MODEL_TIMEOUT_MS);
  const { output } = await asUsage({ purpose: "correct" }, () => generateText({
    model,
    system: rules.correctSystem,
    prompt: correctPrompt(request, notesIn),
    output: Output.object({ schema: outputSchema }),
    abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }));
  if (output.language === "other") return { status: "unsupported_language", rulesVersion: rules.version };

  const source = request.segments ?? [request.text];
  if (!sameShape(source, output.segments)) throw new SegmentMismatchError("The model changed the number of segments");

  const pause = pauses();
  const changes: Change[] = [];
  for (const [segment, text] of source.entries()) {
    await pause();
    const check = correctionCheck(text, rules.glossary);
    const hunks = wordDiff(text, keepOuterSpacing(text, output.segments[segment]!, request.segments !== undefined));
    for (const hunk of await joinMoves(text, hunks, check, pause)) {
      await pause();
      changes.push({
        segment,
        ...hunk,
        reason: reasonFor(hunk, output.changes),
        // Each edit is checked alone, so any subset the person accepts keeps every protected value.
        warnings: check(applyChanges(text, [hunk])),
      });
    }
  }
  return { status: "corrected", language: output.language, changes, notes: output.notes.trim(), rulesVersion: rules.version };
}

const LONGEST_TURN_MS = 20;

/** Checking hundreds of changes takes seconds, and the server has to answer other people in the meantime. */
function pauses(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < LONGEST_TURN_MS) return;
    await new Promise((resolve) => setImmediate(resolve));
    since = performance.now();
  };
}

function joinHunks(text: string, hunks: Hunk[]): Hunk {
  const start = hunks[0]!.start;
  const end = hunks.at(-1)!.end;
  const shifted = hunks.map((hunk) => ({ ...hunk, start: hunk.start - start, end: hunk.end - start }));
  const before = text.slice(start, end);
  return { start, end, before, after: applyChanges(before, shifted) };
}

const wordCount = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

/** Adds, drops or rewrites words, unlike a fixed word or a comma, so it may be one half of a move. */
function rewrites({ before, after }: Hunk): boolean {
  return wordCount(before) !== wordCount(after) || wordCount(before) > 1;
}

/** A move stays within a sentence, so longer groups are not worth the time: each one checks the whole text. */
const LONGEST_MOVE = 8;

/**
 * A phrase moved within a sentence is a deletion and an insertion in the diff. Accepting only one of them garbles
 * the text, so when the deletion would be blocked, both become one change: allowed if together they lose nothing.
 */
async function joinMoves(text: string, source: Hunk[], check: ReturnType<typeof correctionCheck>, pause: () => Promise<void>): Promise<Hunk[]> {
  const checked = new Map<string, boolean>();
  const loses = (hunk: Hunk) => {
    const key = `${hunk.start} ${hunk.end} ${hunk.after}`;
    const known = checked.get(key) ?? check(applyChanges(text, [hunk])).length > 0;
    checked.set(key, known);
    return known;
  };
  let isAnyBlocked = false;
  for (const hunk of source) {
    await pause();
    if (loses(hunk)) isAnyBlocked = true;
  }
  if (!isAnyBlocked) return source;
  let hunks = source;
  for (let size = 2; size <= Math.min(hunks.length, LONGEST_MOVE); size++) {
    for (let from = 0; from + size <= hunks.length; from++) {
      await pause();
      const group = hunks.slice(from, from + size);
      if (!group.some(loses)) continue;
      const joined = joinHunks(text, group);
      if (loses(joined)) continue;
      hunks = [...hunks.slice(0, from), joined, ...hunks.slice(from + size)];
      size = 1;
      break;
    }
  }

  const blockedRewrite = hunks.some((hunk) => rewrites(hunk) && loses(hunk));
  if (!blockedRewrite) return hunks;
  const first = hunks.findIndex(rewrites);
  const last = hunks.findLastIndex(rewrites);
  return [...hunks.slice(0, first), joinHunks(text, hunks.slice(first, last + 1)), ...hunks.slice(last + 1)];
}

/** Models trim their answers. Inside formatted text an edge space can be a real fix, so only a full trim is undone. */
function keepOuterSpacing(source: string, corrected: string, segmented: boolean): string {
  if (segmented && corrected !== corrected.trim()) return corrected;
  const leading = source.match(/^\s*/)?.[0] ?? "";
  const trailing = source.match(/\s*$/)?.[0] ?? "";
  return source.trim() === "" ? source : `${leading}${corrected.trim()}${trailing}`;
}

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []);

function overlap(a: string, b: string): number {
  const other = words(b);
  return [...words(a)].filter((word) => other.has(word)).length;
}

/** The diff decides what changed; the model's own list only explains it. */
function reasonFor(hunk: Hunk, explanations: Explanation[]): string {
  let best = "";
  let bestScore = 0;
  for (const { before, after, reason } of explanations) {
    const shared = overlap(hunk.before, before) + overlap(hunk.after, after);
    const size = words(before).size + words(after).size + words(hunk.before).size + words(hunk.after).size;
    const score = size > 0 ? shared / size : 0;
    if (score > bestScore) {
      bestScore = score;
      best = reason.trim();
    }
  }
  return best;
}
