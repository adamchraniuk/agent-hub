import { createUIMessageStream, createUIMessageStreamResponse, generateId, type LanguageModel, type UIMessage } from "ai";
import { z } from "zod";
import { applyChanges } from "../../shared/changes.ts";
import { type CheckWarning, MAX_TEXT_LENGTH } from "../../shared/types.ts";
import { readCommand } from "./harness/command.ts";
import { correct, SegmentMismatchError } from "./harness/correct.ts";
import { type Rules, withSkills } from "./harness/prompt.ts";
import { EmptyTranslationError, translate } from "./harness/translate.ts";

/** A chat can wait longer than the bubble next to a selection. */
const TIMEOUT_MS = 60_000;

const chatRequest = z.strictObject({
  text: z.string().max(MAX_TEXT_LENGTH + 500).refine((text) => text.trim().length > 0),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.object({ result: z.string().max(MAX_TEXT_LENGTH * 2) }).nullable(),
  selected: z.unknown().optional(),
  skills: z.array(z.object({ name: z.string().min(1).max(80), description: z.string().max(300), content: z.string().min(1).max(6000) })).max(10).default([]),
});

type Step = { title: string; detail?: string; path: string[]; ms: number | null };
export type TextCard = {
  title: string;
  result: string;
  changes: { before: string; after: string; reason: string; blocked: string }[];
  notes: string;
  warnings: string[];
};
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; text: TextCard }>;

const LANGUAGES = { pl: "polski", en: "angielski" };
const KINDS: Record<CheckWarning["kind"], string> = { number: "liczba", url: "adres", email: "e-mail", term: "nazwa", format: "formatowanie" };
const inWords = (warnings: CheckWarning[]) => warnings.map(({ kind, value }) => `${KINDS[kind]}${value ? ` „${value}”` : ""}`);

/** A model with nothing to add sometimes sends quotation marks or a dash. */
const written = (notes: string) => (/[\p{L}\p{N}]/u.test(notes) ? notes : "");

function shown(error: unknown): string {
  // Names only: provider errors carry the request, and with it the user's text.
  console.error(`chat failed ${error instanceof Error ? error.name : "unknown"}`);
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return "Model nie odpowiedział na czas. Spróbuj ponownie albo skróć tekst.";
  if (error instanceof EmptyTranslationError || error instanceof SegmentMismatchError) return "Model odpowiedział w złym formacie. Spróbuj ponownie.";
  return "Model nie odpowiedział. Sprawdź logowanie, klucz albo limit i spróbuj ponownie.";
}

const LOCAL = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
/** Browsers put an Origin on every such request, so a request without one comes from a program on this computer. */
export const fromLocalProgram = (headers: Headers) => !headers.get("origin") && LOCAL.test(headers.get("host") ?? "") && !!headers.get("content-type")?.startsWith("application/json");

export async function chatResponse(request: Request, model: LanguageModel, own: Rules, timeoutMs = TIMEOUT_MS): Promise<Response | null> {
  const parsed = chatRequest.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return null;
  const { text: message, last, skills } = parsed.data;
  const rules = withSkills(own, skills);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]);

  const stream = createUIMessageStream<ChatMessage>({
    onError: shown,
    async execute({ writer }) {
      const status = (text: string) => writer.write({ type: "data-status", data: { text }, transient: true });
      const say = (text: string) => {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
      };
      const timed = async <T>(title: string, detail: string, path: string[], work: Promise<T>): Promise<T> => {
        const started = performance.now();
        const result = await work;
        writer.write({ type: "data-step", data: { title, detail, path, ms: Math.round(performance.now() - started) }, transient: true });
        return result;
      };

      status("Sprawdzam, co zrobić z tekstem.");
      const command = await timed("Model znajduje polecenie", "Tekst wycina kod, więc nie zmieni się w nim ani litera.", ["hub", "chat", "readCommand", "model", "readCommand", "chat"], readCommand(model, message, last?.result, signal));
      if (command.action === "other") return say("Umiem przetłumaczyć tekst między polskim a angielskim oraz poprawić błędy. Napisz „Przetłumacz:” albo „Popraw:” i wklej tekst.");
      if (!command.text) return say(`Wklej tekst, który mam ${command.action === "translate" ? "przetłumaczyć" : "poprawić"}.`);
      if (command.text.length > MAX_TEXT_LENGTH) return say(`Tekst może mieć najwyżej ${MAX_TEXT_LENGTH} znaków. Podziel go na części.`);
      const request = { text: command.text };
      const other = () => say("Obsługuję tylko teksty po polsku i po angielsku.");

      if (command.action === "translate") {
        status("Tłumaczę.");
        const done = await timed("Tłumaczenie", "Kod sprawdza, czy nic nie zginęło.", ["chat", "translate", "rules", "translate", "model", "translate", "checks", "translate", "chat", "hub"], translate({ model, rules, request: { ...request, target: command.target }, timeoutMs, signal }));
        if (done.status !== "translated") return other();
        writer.write({ type: "data-text", data: { title: `Tłumaczenie na ${LANGUAGES[done.targetLanguage]}`, result: done.translation, changes: [], notes: written(done.notes), warnings: inWords(done.warnings) } });
        return say(done.warnings.length ? "Przetłumaczyłem, ale w wyniku czegoś brakuje. Sprawdź uwagi na karcie." : "Gotowe.");
      }

      status("Poprawiam i zapisuję powód każdej zmiany.");
      const done = await timed("Poprawianie", "Listę zmian liczy kod z różnicy między wersjami.", ["chat", "correct", "rules", "correct", "model", "correct", "checks", "correct", "chat", "hub"], correct({ model, rules, request, timeoutMs, signal }));
      if (done.status !== "corrected") return other();
      const kept = done.changes.filter((change) => !change.warnings.length);
      writer.write({ type: "data-text", data: {
        title: "Poprawiony tekst", result: applyChanges(command.text, kept), notes: written(done.notes), warnings: [],
        changes: done.changes.map(({ before, after, reason, warnings }) => ({ before, after, reason, blocked: warnings.length ? `Pominięta, bo zniknęłoby: ${inWords(warnings).join(", ")}` : "" })),
      } });
      say(kept.length ? `Poprawki: ${kept.length}.` : "Nie znalazłem błędów.");
    },
  });
  return createUIMessageStreamResponse({ stream });
}
