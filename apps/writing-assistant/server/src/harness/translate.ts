import { generateText, Output, type LanguageModel } from "ai";
import { asUsage } from "model-usage";
import { spoken } from "language";
import { z } from "zod";
import type { CheckWarning, Language, TranslateRequest, TranslateResult } from "../../../shared/types.ts";
import { checkTranslation } from "./checks.ts";
import { retryPrompt, translatePrompt, type Rules } from "./prompt.ts";
import { gapsBetween, joinSegments, sameShape, withOriginalSpacing } from "../../../shared/segments.ts";

export const MODEL_TIMEOUT_MS = 15_000;

// Every field is required: strict structured-output modes reject optional properties.
const plainSchema = z.object({
  sourceLanguage: z.enum(["pl", "en", "other"]),
  translation: z.string(),
  notes: z.string(),
});
const segmentedSchema = z.object({
  sourceLanguage: z.enum(["pl", "en", "other"]),
  segments: z.array(z.string()),
  notes: z.string(),
});

export class EmptyTranslationError extends Error {
  override name = "EmptyTranslationError";
}

export type TranslateOptions = {
  model: LanguageModel;
  rules: Rules;
  request: TranslateRequest;
  /** The language of the notes, by default that of the screen. */
  notesIn?: Language;
  timeoutMs?: number;
  /** Ends the work earlier, for example when the user stops it. */
  signal?: AbortSignal;
};

type Translated = Extract<TranslateResult, { status: "translated" }>;

export async function translate({ model, rules, request, notesIn = spoken(), timeoutMs, signal }: TranslateOptions): Promise<TranslateResult> {
  const timeout = AbortSignal.timeout(timeoutMs ?? MODEL_TIMEOUT_MS);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const prompt = translatePrompt(request, notesIn);

  const ask = <T>(work: () => T): T => asUsage({ purpose: "translate" }, work);

  const attempt = async (attemptPrompt: string): Promise<TranslateResult> => {
    const call = { model, system: rules.translateSystem, prompt: attemptPrompt, abortSignal };
    if (!request.segments) {
      const { output } = await ask(() => generateText({ ...call, output: Output.object({ schema: plainSchema }) }));
      return toResult(output.sourceLanguage, output.translation, undefined, output.notes, []);
    }
    const { output } = await ask(() => generateText({ ...call, output: Output.object({ schema: segmentedSchema }) }));
    const source = request.segments;
    if (!sameShape(source, output.segments)) {
      return toResult(output.sourceLanguage, output.segments.join(" "), undefined, output.notes, [
        { kind: "format", value: "" },
      ]);
    }
    const segments = output.segments.map((segment, index) => withOriginalSpacing(source[index]!, segment));
    const translation = joinSegments(segments, gapsBetween(request.text, source) ?? []);
    return toResult(output.sourceLanguage, translation, segments, output.notes, []);
  };

  const toResult = (
    sourceLanguage: "pl" | "en" | "other",
    translation: string,
    segments: string[] | undefined,
    notes: string,
    formatWarnings: CheckWarning[],
  ): TranslateResult => {
    if (sourceLanguage === "other") return { status: "unsupported_language", rulesVersion: rules.version };
    if (!translation.trim()) throw new EmptyTranslationError("The model returned an empty translation");
    const targetLanguage = request.target ?? (sourceLanguage === "pl" ? "en" : "pl");
    return {
      status: "translated",
      sourceLanguage,
      targetLanguage,
      translation,
      ...(segments && { segments }),
      notes: notes.trim(),
      warnings: [...formatWarnings, ...checkTranslation(request.text, translation, targetLanguage, rules.glossary)],
      rulesVersion: rules.version,
    };
  };

  const first = await attempt(prompt);
  if (first.status !== "translated" || first.warnings.length === 0) return first;
  const second = await attempt(retryPrompt(prompt, answerOf(first), first.warnings)).catch(() => undefined);
  return second?.status === "translated" && second.warnings.length < first.warnings.length ? second : first;
}

function answerOf(result: Translated): string {
  return result.segments ? JSON.stringify(result.segments) : result.translation;
}
