import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import type { HubSkills } from "agent-models/skills";
import type { Language } from "language";
import type { Sheet } from "../agent/sheet.ts";
import { addOwn, countWords, type Earlier, framed, withoutOwn, wordsIn } from "./earlier.ts";
import { type Asks, type Letter, type Matters, plainLetter, refusalOf, tidy, writeLetter } from "./letter.ts";

/** A shorter letter may have so much of what is not the person's own, and the model is asked for less, because it stops too early. */
const [MOST, ASKED] = [0.7, 0.6];
const TRIES = 2;

export interface Composed {
  /** What the person gets. */
  letter: Letter;
  /** The same without the words of the person, to know them later. */
  drafted: string;
  /** "kept" is the earlier letter without a change, and "program" the letter in the words of code. */
  by: "model" | "kept" | "program";
  /** Null when the model has not said it. */
  asks: Asks | null;
  tries: number;
  /** Why it is not the model's. */
  reason: string | null;
  error?: Error;
  /** When it is shorter by less than it should be. */
  words?: { before: number; now: number };
}

interface Around {
  message: string;
  matters: Matters;
  earlier: Earlier | null;
  sheet: Sheet;
  language: Language;
  skills: HubSkills;
  signal: AbortSignal;
}

/** Called in the language of the letter. */
export async function composeLetter(asking: (ask: () => ReturnType<typeof writeLetter>) => Promise<Letter & { asks?: Asks }>, model: ModelCall, { message, matters, earlier, sheet, language, skills, signal }: Around): Promise<Composed> {
  const { matters: given, ...plain } = plainLetter(sheet, matters);
  const before = earlier ? wordsIn(earlier.body) : 0;
  const mine = earlier ? countWords(earlier.own.join(" ")) : 0;
  const share = (part: number) => mine + Math.floor((before - mine) * part);
  const length = earlier ? { now: before, most: share(ASKED) } : undefined;
  let asks: Asks | null = earlier ? null : "new";
  let best: { letter: Letter; words: number } | undefined;
  let tried: { letter: Letter; why: string } | undefined;
  let reason: string | null = null;
  let error: Error | undefined;
  let tries = 0;
  while (tries < TRIES) {
    tries++;
    let raw: Letter & { asks?: Asks };
    try {
      raw = await asking(() => writeLetter(model, { message, matters: given, earlier, ...(length && { length }), ...(tried && { tried }) }, language, skills, signal));
    } catch (caught) {
      if (signal.aborted || !(caught instanceof ModelFailure || caught instanceof ProviderFailure)) throw caught;
      error = caught;
      break;
    }
    asks ??= raw.asks ?? "new";
    const letter = tidy(raw);
    const words = wordsIn(letter.body);
    reason = refusalOf(letter, sheet, matters, earlier, asks);
    if (reason === null && (!best || words < best.words)) best = { letter, words };
    if (asks !== "shorter" || (reason === null && words <= share(MOST))) break;
    tried = { letter, why: reason === null ? `It has ${words} words, and at most ${length!.most} are allowed.` : `${reason}.` };
  }

  const result = (by: Composed["by"], letter: Letter, more: Partial<Composed> = {}): Composed => {
    const from = asks === "new" ? null : earlier;
    return { letter: from ? { ...letter, body: framed(letter.body, from) } : letter, drafted: from ? withoutOwn(letter.body, from) : letter.body, by, asks, tries, reason, ...(error && { error }), ...more };
  };
  if (best && (asks !== "shorter" || best.words < before)) {
    return result("model", best.letter, { reason: null, error: undefined, ...(asks === "shorter" && best.words > share(MOST) && { words: { before, now: best.words } }) });
  }
  if (best) reason = "not shorter";
  if (earlier && asks !== "new" && refusalOf(earlier, sheet, matters, earlier, "changed") === null) return result("kept", earlier);
  return result("program", asks === "new" || !earlier ? plain : { ...plain, body: addOwn(plain.body, earlier) });
}
