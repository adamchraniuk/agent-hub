import { generateText, Output, type LanguageModel } from "ai";
import { spoken } from "language";
import { asUsage } from "model-usage";
import { z } from "zod";
import { withOriginalSpacing } from "../../../shared/segments.ts";
import type { CheckWarning, Language } from "../../../shared/types.ts";
import { checkRewrite } from "./checks.ts";
import { retryPrompt, rewritePrompt, type Rules, type Style } from "./prompt.ts";
import { EmptyTranslationError, MODEL_TIMEOUT_MS } from "./translate.ts";

const outputSchema = z.object({ language: z.enum(["pl", "en", "other"]), text: z.string(), notes: z.string() });

export type RewriteResult =
  | { status: "rewritten"; text: string; notes: string; warnings: CheckWarning[] }
  /** The model said something that the text does not, also after it was told so. */
  | { status: "added_facts"; added: CheckWarning[] }
  /** The text cannot be shorter, or is formal already. */
  | { status: "unchanged" }
  | { status: "unsupported_language" };

interface RewriteOptions {
  model: LanguageModel;
  rules: Rules;
  text: string;
  style: Style;
  /** The language of the notes, by default that of the screen. */
  notesIn?: Language;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

export async function rewrite({ model, rules, text, style, notesIn = spoken(), timeoutMs, signal }: RewriteOptions): Promise<RewriteResult> {
  const timeout = AbortSignal.timeout(timeoutMs ?? MODEL_TIMEOUT_MS);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const prompt = rewritePrompt(text, style, notesIn);

  const attempt = async (attemptPrompt: string) => {
    const { output } = await asUsage({ purpose: style }, () => generateText({ model, system: rules.rewriteSystem, prompt: attemptPrompt, output: Output.object({ schema: outputSchema }), abortSignal }));
    if (output.language === "other") return null;
    if (!output.text.trim()) throw new EmptyTranslationError("The model returned an empty text");
    const written = withOriginalSpacing(text, output.text);
    const { missing, added } = checkRewrite(text, written, rules.glossary);
    const isSame = flat(written) === flat(text);
    const isLonger = style === "shorter" && !isSame && flat(written).length >= flat(text).length;
    return { text: written, notes: output.notes.trim(), missing, added, isSame, isLonger, /** A made-up fact is worse than anything that is missing. */
      faults: added.length * 1000 + missing.length + Number(isLonger) };
  };

  const first = await attempt(prompt);
  if (!first) return { status: "unsupported_language" };
  const second = first.faults
    ? await attempt(retryPrompt(prompt, first.text, first.missing, [
        ...first.added.map(({ kind, value }) => `the text does not have this ${kind}, so remove it: ${JSON.stringify(value)}`),
        ...(first.isLonger ? ["the new version is not shorter than the text"] : []),
      ])).catch(() => null)
    : null;
  const best = second && second.faults < first.faults ? second : first;
  if (best.added.length) return { status: "added_facts", added: best.added };
  if (best.isSame || best.isLonger) return { status: "unchanged" };
  return { status: "rewritten", text: best.text, notes: best.notes, warnings: best.missing };
}
