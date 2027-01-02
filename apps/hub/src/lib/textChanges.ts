import type { ArtifactData, HubMessage, TextBefore, TextData } from "./contract";
import { lastCard, textOf, threadOf } from "./stream/thread";

export type Change = TextData["changes"][number];
/** A stretch of a text: the same in both, or a change of the agent. A blocked one was left out, so its words are in both. */
export type Piece = string | Change;

/** So that a text of one repeated letter cannot hold the page. */
const MOST_STEPS = 1_000_000;

/**
 * Finds the text that these changes turned into `result`. It stands somewhere in `said`, because the card has neither the text itself nor the places of the changes.
 * Null when there is none, so nothing is ever guessed.
 */
export function beforeChanges(said: string, { result, changes }: Pick<TextData, "result" | "changes">): { text: string; pieces: Piece[] } | null {
  const made = changes.filter((c) => !c.blocked);
  const shifts = made.reduce<number[]>((all, c) => [...all, all.at(-1)! + c.after.length - c.before.length], [0]);
  type Step = { change: number; at: number; earlier: Step | null };
  let steps = 0;
  const from = (start: number): { end: number; places: number[] } | null => {
    const seen = new Set<number>();
    const open: { at: number; done: Step | null; next: number }[] = [{ at: start, done: null, next: 0 }];
    for (let now = open.pop(); now; now = open.pop()) {
      let { at } = now;
      const { done, next } = now;
      for (;;) {
        const key = at * (made.length + 1) + next;
        if (seen.has(key) || ++steps > MOST_STEPS) break;
        seen.add(key);
        const to = at - start + shifts[next]!;
        const change = made[next];
        if (!change && to === result.length) {
          const places: number[] = [];
          for (let step = done; step; step = step.earlier) places.unshift(step.at);
          return { end: at, places };
        }
        const same = at < said.length && said[at] === result[to];
        if (change && said.startsWith(change.before, at) && result.startsWith(change.after, to)) {
          if (same) open.push({ at: at + 1, done, next });
          open.push({ at: at + change.before.length, done: { change: next, at, earlier: done }, next: next + 1 });
          break;
        }
        if (!same) break;
        at++;
      }
    }
    return null;
  };

  /** The request stands before or after the text, so the text touches an end of the message. */
  const [first, last] = [said.length - said.trimStart().length, said.trimEnd().length];
  let found: { start: number; end: number; places: number[] } | null = null;
  for (let start = 0; start <= last && steps <= MOST_STEPS; start++) {
    const one = from(start);
    if (!one) continue;
    found ??= { start, ...one };
    if (one.end < last && start > first) continue;
    found = { start, ...one };
    break;
  }
  if (!found) return null;

  const pieces: Piece[] = [];
  let at = found.start;
  made.forEach((change, i) => {
    pieces.push(said.slice(at, found.places[i]), change);
    at = found.places[i]! + change.before.length;
  });
  pieces.push(said.slice(at, found.end));
  const text = said.slice(found.start, found.end);
  const marked = changes.filter((c) => c.blocked && c.before && text.split(c.before).length === 2).reduce((all, change) => all.flatMap((piece) => {
    const place = typeof piece === "string" ? piece.indexOf(change.before) : -1;
    return typeof piece !== "string" || place < 0 ? [piece] : [piece.slice(0, place), change, piece.slice(place + change.before.length)];
  }), pieces);
  return { text, pieces: marked.filter((piece) => piece !== "") };
}

/** The text of a correction with each change in its place, or null when nobody knows it for certain. */
export function correctionOf(data: TextData, before: TextBefore | null | undefined): { text: string; pieces: Piece[] } | null {
  if (data.source) return placed(data, data.source);
  const found = before?.exact ? beforeChanges(before.text, data) : null;
  return found?.text === before?.text ? found : null;
}

function placed({ result, changes }: TextData, { text, at }: NonNullable<TextData["source"]>): { text: string; pieces: Piece[] } | null {
  const pieces: Piece[] = [];
  let end = 0;
  for (const [i, change] of changes.entries()) {
    const start = at[i];
    if (start === undefined || start < end || !text.startsWith(change.before, start)) return null;
    pieces.push(text.slice(end, start), change);
    end = start + change.before.length;
  }
  pieces.push(text.slice(end));
  return textWith(pieces, new Set(changes.filter((c) => c.left))) === result ? { text, pieces: pieces.filter((piece) => piece !== "") } : null;
}

/** The text when the person keeps their own words in place of the changes that are `left`. */
export const textWith = (pieces: Piece[], left: ReadonlySet<Change>): string => pieces.map((p) => (typeof p === "string" ? p : p.blocked || left.has(p) ? p.before : p.after)).join("");

/** The Artifact that the text of this answer is. */
export const artifactIn = (answer: HubMessage): ArtifactData | undefined => answer.parts.flatMap((p) => (p.type === "data-artifact" && p.data.kind === "text" ? [p.data] : [])).at(-1);

/** What the agent worked on in this answer: its last result, or the message of the person. */
export function beforeAnswer(messages: HubMessage[], answer: HubMessage): TextBefore | null {
  const data = answer.parts.findLast((p) => p.type === "data-text")?.data;
  if (data?.source) return { text: data.source.text, exact: true };
  if (!data || answer.metadata?.continued) return null;
  const thread = threadOf(messages, "writing", answer.id);
  const earlier = thread.slice(0, thread.findIndex((m) => m.id === answer.id));
  const last = lastCard(earlier, "writing");
  const previous = last?.artifact?.id && last.artifact.id === artifactIn(answer)?.id ? (last.data as TextData).result : null;
  if (previous !== null) return { text: previous, exact: true };
  const said = textOf(earlier.findLast((m) => m.role === "user"));
  if (!said) return null;
  const found = data.changes.length || said.includes(data.result) ? beforeChanges(said, data) : null;
  return found ? { text: found.text, exact: true } : { text: said, exact: false };
}

/** The same for a saved version, from the conversation in which it was made. */
export function beforeVersion(messages: HubMessage[], id: string, version: number): TextBefore | null {
  for (const answer of messages) {
    const artifact = answer.metadata?.continued ? undefined : artifactIn(answer);
    if (artifact?.id === id && artifact.version === version) return beforeAnswer(messages, answer);
  }
  return null;
}

export const wordsIn = (text: string) => text.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0;
