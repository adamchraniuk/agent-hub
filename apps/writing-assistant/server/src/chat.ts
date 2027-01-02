import { PlaceRefused } from "agent-models/places";
import { createUIMessageStream, createUIMessageStreamResponse, generateId, type UIMessage } from "ai";
import { type Both, inSpoken, say } from "language";
import { inLanguage } from "language/server";
import { z } from "zod";
import { type CheckWarning, type Language, MAX_TEXT_LENGTH } from "../../shared/types.ts";
import { readJson } from "./body.ts";
import { readCommand } from "./harness/command.ts";
import { checkCorrected } from "./harness/checks.ts";
import { correct, SegmentMismatchError } from "./harness/correct.ts";
import { type Corrected, type Fix, withChoice, withFixes } from "./harness/fixes.ts";
import { type Rules, type Style, withSkills } from "./harness/prompt.ts";
import { rewrite } from "./harness/rewrite.ts";
import { EmptyTranslationError, translate } from "./harness/translate.ts";
import type { ResolvedModel } from "./llm.ts";

/** A chat can wait longer than the bubble next to a selection. */
const TIMEOUT_MS = 60_000;

/** The hub sends the whole last card and up to ten skills with each message. */
const MAX_BODY = 1_000_000;

const chatRequest = z.strictObject({
  text: z.string().max(MAX_TEXT_LENGTH + 500).refine((text) => text.trim().length > 0),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.looseObject({ result: z.string().max(MAX_TEXT_LENGTH * 2) }).nullable(),
  selected: z.unknown().optional(),
  /** The key of the Artifact that the last card is. */
  artifact: z.string().max(200).optional(),
  /** A click on the last card, which needs no model. */
  act: z.unknown().optional(),
  skills: z.array(z.object({ name: z.string().min(1).max(80), description: z.string().max(300), content: z.string().min(1).max(6000) })).max(10).default([]),
});

type Step = { title: string; detail?: string; path: string[]; ms: number | null };
export type TextCard = {
  title: string;
  result: string;
  changes: Fix[];
  /** Only in a correction: the text before, and where the changes stand in it. The hub gives it back with the card. */
  source?: Corrected["source"];
  notes: string;
  warnings: string[];
};
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; text: TextCard; artifact: { kind: "text"; key?: string; name: string } }>;

const TRANSLATED: Record<Language, Both> = { pl: { pl: "Tłumaczenie na polski", en: "Translation into Polish" }, en: { pl: "Tłumaczenie na angielski", en: "Translation into English" } };
const REWRITTEN: Record<Style, { title: Both; status: Both; missing: Both; unchanged: Both }> = {
  shorter: {
    title: { pl: "Krótsza wersja", en: "Shorter version" }, status: { pl: "Skracam.", en: "Writing it shorter." },
    missing: { pl: "Wklej tekst, który mam skrócić.", en: "Paste the text that I should shorten." },
    unchanged: { pl: "Nie umiem napisać tego krócej bez utraty treści, więc nie ma nowej wersji.", en: "I cannot write this shorter without losing what it says, so there is no new version." },
  },
  formal: {
    title: { pl: "Oficjalna wersja", en: "Formal version" }, status: { pl: "Piszę oficjalnie.", en: "Writing it formally." },
    missing: { pl: "Wklej tekst, który mam napisać oficjalnie.", en: "Paste the text that I should write formally." },
    unchanged: { pl: "Ten tekst jest już oficjalny, więc nie ma nowej wersji.", en: "This text is formal already, so there is no new version." },
  },
};
const KINDS: Record<CheckWarning["kind"], Both> = {
  number: { pl: "liczba", en: "number" }, url: { pl: "adres", en: "address" }, email: { pl: "e-mail", en: "e-mail" }, term: { pl: "nazwa", en: "name" }, format: { pl: "formatowanie", en: "formatting" },
};
const inWords = (warnings: CheckWarning[]) => warnings.map(({ kind, value }) => `${inSpoken(KINDS[kind])}${value ? say(` „${value}”`, ` “${value}”`) : ""}`);

const NAME_LENGTH = 60;
const nameOf = ({ title, result }: TextCard) => {
  const words = result.replace(/\s+/g, " ").trim();
  return `${title}: ${words.length > NAME_LENGTH ? `${words.slice(0, NAME_LENGTH).trimEnd()}…` : words}`;
};

/** A model with nothing to add sometimes sends quotation marks or a dash. */
const written = (notes: string) => (/[\p{L}\p{N}]/u.test(notes) ? notes : "");

export const refusedPlace = ({ reason }: PlaceRefused): string =>
  reason === "person"
    ? say("Agent pracuje już nad kilkoma Twoimi tekstami. Poczekaj, aż skończy jeden z nich.", "The agent is already working on several of your texts. Wait until one is done.")
    : say("Z agenta korzysta teraz wiele osób. Spróbuj ponownie za chwilę.", "Many people are using the agent now. Try again in a moment.");

function shown(error: unknown): string {
  if (error instanceof PlaceRefused) return refusedPlace(error);
  // Names only: provider errors carry the request, and with it the user's text.
  console.error(`chat failed ${error instanceof Error ? error.name : "unknown"}`);
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return say("Model nie odpowiedział na czas. Spróbuj ponownie albo skróć tekst.", "The model did not answer in time. Try again or shorten the text.");
  if (error instanceof EmptyTranslationError || error instanceof SegmentMismatchError) return say("Model odpowiedział w złym formacie. Spróbuj ponownie.", "The model answered in the wrong format. Try again.");
  return say("Model nie odpowiedział. Sprawdź logowanie, klucz albo limit i spróbuj ponownie.", "The model did not answer. Check the login, the key or the limit and try again.");
}

const LOCAL = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
/** The person took or left changes on the last card. Code counts the text again, so the browser sends only their numbers. */
function chosen(last: unknown, act: unknown, key: string | undefined, rules: Rules): Response {
  const stream = createUIMessageStream<ChatMessage>({
    onError: shown,
    execute: ({ writer }) => {
      const started = performance.now();
      const card = withChoice(last, act);
      const id = generateId();
      const reply = (delta: string) => {
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta });
        writer.write({ type: "text-end", id });
      };
      if (!card) return reply(say("Ten wybór nie pasuje już do ostatniego tekstu, więc nic nie zapisałem. Otwórz ostatni tekst i wybierz jeszcze raz.", "This choice does not fit the last text any more, so I saved nothing. Open the last text and choose again."));
      const data: TextCard = { ...card, warnings: inWords(checkCorrected(card.source.text, card.result, rules.glossary)) };
      const own = card.changes.filter(({ left }) => left).length;
      const taken = card.changes.filter(({ blocked, left }) => !blocked && !left).length;
      writer.write({ type: "data-step", data: { title: say("Wybór poprawek", "Choice of the fixes"), detail: say("Kod liczy tekst jeszcze raz, bez modelu.", "Code counts the text again, without the model."), path: ["hub", "chat", "fixes", "checks", "fixes", "chat", "hub"], ms: Math.round(performance.now() - started) }, transient: true });
      writer.write({ type: "data-text", data });
      writer.write({ type: "data-artifact", data: { kind: "text", ...(key && { key }), name: nameOf(data) } });
      reply(say(`Zapisane. Przyjęte poprawki: ${taken}, zostaje Twoje: ${own}.`, `Saved. Fixes taken: ${taken}, kept as yours: ${own}.`));
    },
  });
  return createUIMessageStreamResponse({ stream });
}

/** Browsers put an Origin on every such request, so a request without one comes from a program on this computer. */
export const fromLocalProgram = (headers: Headers) => !headers.get("origin") && LOCAL.test(headers.get("host") ?? "") && !!headers.get("content-type")?.startsWith("application/json");

/** Null when the data is wrong. */
export async function chatResponse(request: Request, resolved: ResolvedModel, own: Rules, inPlace: (work: () => Promise<void>) => Promise<void>, timeoutMs = TIMEOUT_MS): Promise<Response | null> {
  const parsed = chatRequest.safeParse(await readJson(request, MAX_BODY));
  if (!parsed.success) return null;
  const { text: message, last, artifact, skills, act } = parsed.data;
  if (act !== undefined) return chosen(last, act, artifact, own);
  if (!resolved.ok) return Response.json({ error: inSpoken(resolved.reason) }, { status: 503 });
  const { model } = resolved;
  const rules = withSkills(own, skills);
  const left = request.signal;

  const stream = createUIMessageStream<ChatMessage>({
    onError: shown,
    execute: ({ writer }) => inPlace(async () => {
      const signal = AbortSignal.any([left, AbortSignal.timeout(timeoutMs)]);
      const status = (text: string) => writer.write({ type: "data-status", data: { text }, transient: true });
      /** The answer is in the language of the message, the statuses and cards in that of the screen. */
      const reply = (text: () => string) => {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: inLanguage(command.language, text) });
        writer.write({ type: "text-end", id });
      };
      const show = (data: TextCard) => {
        writer.write({ type: "data-text", data });
        writer.write({ type: "data-artifact", data: { kind: "text", ...(command.previous && { key: artifact }), name: nameOf(data) } });
      };
      const timed = async <T>(title: string, detail: string, path: string[], work: Promise<T>): Promise<T> => {
        const started = performance.now();
        const result = await work;
        writer.write({ type: "data-step", data: { title, detail, path, ms: Math.round(performance.now() - started) }, transient: true });
        return result;
      };

      status(say("Sprawdzam, co zrobić z tekstem.", "Checking what to do with the text."));
      const command = await timed(say("Model znajduje polecenie", "The model finds the request"), say("Tekst wycina kod, więc nie zmieni się w nim ani litera.", "Code cuts out the text, so not a letter of it changes."), ["hub", "chat", "readCommand", "model", "readCommand", "chat"], readCommand(model, message, last?.result, signal));
      if (command.action === "other") return reply(() => say("Umiem przetłumaczyć tekst między polskim a angielskim, poprawić błędy oraz napisać go krócej albo oficjalnie. Napisz na przykład „Przetłumacz:” albo „Popraw:” i wklej tekst.", "I can translate a text between Polish and English, correct mistakes, and write it shorter or formally. Write for example “Translate:” or “Correct:” and paste the text."));
      const style = command.action === "shorter" || command.action === "formal" ? command.action : null;
      if (!command.text) return reply(() => style ? inSpoken(REWRITTEN[style].missing) : command.action === "translate" ? say("Wklej tekst, który mam przetłumaczyć.", "Paste the text that I should translate.") : say("Wklej tekst, który mam poprawić.", "Paste the text that I should correct."));
      if (command.text.length > MAX_TEXT_LENGTH) return reply(() => say(`Tekst może mieć najwyżej ${MAX_TEXT_LENGTH} znaków. Podziel go na części.`, `The text can have at most ${MAX_TEXT_LENGTH} characters. Divide it into parts.`));
      const request = { text: command.text };
      const other = () => reply(() => say("Obsługuję tylko teksty po polsku i po angielsku.", "I work only with texts in Polish and English."));

      if (command.action === "translate") {
        status(say("Tłumaczę.", "Translating."));
        const done = await timed(say("Tłumaczenie", "Translation"), say("Kod sprawdza, czy nic nie zginęło.", "Code checks that nothing was lost."), ["chat", "translate", "rules", "translate", "model", "translate", "checks", "translate", "chat", "hub"], translate({ model, rules, request: { ...request, target: command.target }, notesIn: command.language, timeoutMs, signal }));
        if (done.status !== "translated") return other();
        show({ title: inSpoken(TRANSLATED[done.targetLanguage]), result: done.translation, changes: [], notes: written(done.notes), warnings: inWords(done.warnings) });
        return reply(() => done.warnings.length ? say("Przetłumaczyłem, ale w wyniku czegoś brakuje. Sprawdź uwagi na karcie.", "The translation is ready, but something is missing from it. See the remarks on the card.") : say("Gotowe.", "Done."));
      }

      if (style) {
        const words = REWRITTEN[style];
        status(inSpoken(words.status));
        const done = await timed(inSpoken(words.title), say("Kod sprawdza, czy nic nie zginęło i nic nie zostało dopisane.", "Code checks that nothing was lost and nothing was added."), ["chat", "rewrite", "rules", "rewrite", "model", "rewrite", "checks", "rewrite", "chat", "hub"], rewrite({ model, rules, text: command.text, style, notesIn: command.language, timeoutMs, signal }));
        if (done.status === "unsupported_language") return other();
        if (done.status === "unchanged") return reply(() => inSpoken(words.unchanged));
        if (done.status === "added_facts") return reply(() => say(`Model dopisał coś, czego nie ma w tekście: ${inWords(done.added).join(", ")}. Nie pokazuję tej wersji. Spróbuj ponownie.`, `The model added something that the text does not say: ${inWords(done.added).join(", ")}. I do not show this version. Try again.`));
        show({ title: inSpoken(words.title), result: done.text, changes: [], notes: written(done.notes), warnings: inWords(done.warnings) });
        return reply(() => done.warnings.length ? say("Nowa wersja jest gotowa, ale czegoś w niej brakuje. Sprawdź uwagi na karcie.", "The new version is ready, but something is missing from it. See the remarks on the card.") : say("Gotowe.", "Done."));
      }

      status(say("Poprawiam i zapisuję powód każdej zmiany.", "Correcting and noting the reason for each change."));
      const done = await timed(say("Poprawianie", "Correction"), say("Listę zmian liczy kod z różnicy między wersjami.", "Code makes the list of changes from the difference between the versions."), ["chat", "correct", "rules", "correct", "model", "correct", "checks", "correct", "chat", "hub"], correct({ model, rules, request, notesIn: command.language, timeoutMs, signal }));
      if (done.status !== "corrected") return other();
      const kept = done.changes.filter((change) => !change.warnings.length);
      show({
        title: say("Poprawiony tekst", "Corrected text"), notes: written(done.notes), warnings: [],
        ...withFixes(command.text, done.changes.map(({ start }) => start), done.changes.map(({ before, after, reason, warnings }) => ({ before, after, reason, blocked: warnings.length ? say(`Pominięta, bo zniknęłoby: ${inWords(warnings).join(", ")}`, `Left out, because this would be lost: ${inWords(warnings).join(", ")}`) : "" }))),
      });
      reply(() => kept.length ? say(`Poprawki: ${kept.length}.`, `Corrections: ${kept.length}.`) : say("Nie znalazłem błędów.", "I found no mistakes."));
    }),
  });
  return createUIMessageStreamResponse({ stream });
}
