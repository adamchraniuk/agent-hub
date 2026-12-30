import { isDeepStrictEqual } from "node:util";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { say, spoken } from "language";
import { inLanguage } from "language/server";
import { z } from "zod";
import { unsure } from "../agent/command";
import { hubSkills, withHubSkills } from "agent-models/skills";
import { ModelFailure } from "../agent/model";
import { budgetProblem } from "../budget";
import { buildKey, buildName } from "../buildNames";
import { type Note, type Step, throughHub } from "../flow/trace";
import { zl } from "../rules";
import { forPerson } from "../server/places";
import { shownError } from "../server/respond";
import { command, loadCatalog, type Proposals, propose, revise, understand } from "../server/service";
import { loadSkills } from "../skills";
import { languageOfText } from "../textLanguage";
import { KINDS } from "../types";
import { type ChatCards, type ChatState, chatState, inWords, withCards } from "./cards";

const MAX_TEXT = 4000;
const MAX_REQUEST = 600;

export const chatRequest = z.strictObject({
  text: z.string().trim().min(1).max(MAX_TEXT),
  /** The data of the last card that this agent sent in the conversation. */
  last: chatState.nullable(),
  /** The build that the user has selected on the card. */
  selected: z.string().max(80).optional(),
  /** The key of the Artifact that the last card is. */
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
});
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; pcBuilds: ChatCards; artifact: { kind: "pcBuilds"; key?: string; name: string } }>;
type Chunk = InferUIMessageChunk<ChatMessage>;

/** One answer in a chat: what is being done, the cards and the text. */
export function chatTurn({ text, last, selected, artifact, skills: fromHub }: z.infer<typeof chatRequest>, signal: AbortSignal, person: string): ReadableStream<Chunk> {
  return createUIMessageStream<ChatMessage>({
    onError: shownError,
    execute: ({ writer }) => withHubSkills(fromHub, () => forPerson(person, async () => {
      const [catalog, skills] = [await loadCatalog(), await loadSkills()];
      const status = (words: string) => writer.write({ type: "data-status", data: { text: words }, transient: true });
      const live: Note = (step) => writer.write({ type: "data-step", data: throughHub(step), transient: true });
      /** The answer is in the language of the message, the statuses and cards in that of the screen. */
      const tell = (words: () => string) => {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: inLanguage(language, words) });
        writer.write({ type: "text-end", id });
      };
      const show = (state: ChatState): ChatCards => {
        const data = withCards(catalog, skills, state);
        writer.write({ type: "data-pcBuilds", data });
        if (data.cards.length) writer.write({ type: "data-artifact", data: { kind: "pcBuilds", key, name: `${say("Komputer", "Computer")}: ${data.summary}` } });
        return data;
      };
      const totals = (data: ChatCards) => data.cards.map((c) => `**${c.name}**: ${c.total}`).join(", ");
      const tooLittle = (known: ChatState, { shortage }: Extract<Proposals, { shortage: unknown }>) => {
        const [price, missing] = [zl(shortage.price), zl(shortage.missing)];
        if (known.proposals) return tell(() => say(`Budżet jest za mały. Najtańszy pasujący zestaw kosztuje ${price}, czyli brakuje ${missing}. Twoje zestawy zostają bez zmian. Podaj wyższą kwotę albo zmień wymagania.`, `The budget is too small. The cheapest build that works costs ${price}, so ${missing} is missing. Your builds stay as they are. Give a higher amount or change the requirements.`));
        show({ ...known, shortage, lost: [], question: null });
        tell(() => say(`Budżet jest za mały. Najtańszy pasujący zestaw kosztuje ${price}, czyli brakuje ${missing}. Podaj wyższą kwotę albo zmień wymagania.`, `The budget is too small. The cheapest build that works costs ${price}, so ${missing} is missing. Give a higher amount or change the requirements.`));
      };

      const called = (name: string | null | undefined) => (name ? last?.proposals?.find((p) => buildKey(p.name) === buildKey(name)) : undefined);
      const only = (data: ChatCards, name: string) => totals({ ...data, cards: data.cards.filter((c) => buildKey(c.name) === buildKey(name)) });
      const language = languageOfText(text) ?? languageOfText(last?.text ?? "") ?? spoken();

      const chosen = called(selected ?? last?.chosen) ?? last?.proposals?.[0];
      let words = text;
      let key: string | undefined;
      let budget: number | null = null;
      if (last) {
        status(say("Sprawdzam, czego dotyczy wiadomość.", "Checking what the message is about."));
        const names = last.proposals?.map((p) => buildName(p.name)) ?? [];
        const asked = await command({ shown: inWords(withCards(catalog, skills, last), chosen && buildName(chosen.name)), builds: names, budget: last.needs.budget }, text, signal, live);
        if (asked.action === "question") return tell(() => asked.answer ?? unsure());
        budget = asked.budget;
        if (asked.action !== "new") key = artifact;

        const target = called(asked.build) ?? chosen;
        if (asked.action === "choose" && target && last.proposals) {
          const data = show({ ...last, chosen: target.name });
          return tell(() => `${say("Wybrany", "Chosen")}: ${only(data, target.name)}. ${say("Zmiany będą dotyczyć tego zestawu. Zakupów nie robię, lista części jest na karcie.", "Changes will apply to this build. I do not buy anything, the list of parts is on the card.")}`);
        }
        if (asked.action === "change" && target) {
          const problem = inLanguage(language, () => (budget === null ? null : budgetProblem(budget)));
          if (problem) return tell(() => problem);
          status(say(`Poprawiam zestaw „${target.name}”. To trwa zwykle od 20 do 90 sekund.`, `Correcting the build “${buildName(target.name)}”. This usually takes 20 to 90 seconds.`));
          const needs = { ...last.needs, ...(budget !== null && { budget }) };
          const answer = await revise(needs, last.fixed, {}, target.build, target.name, text.slice(0, MAX_REQUEST), signal, live, language);
          if ("shortage" in answer) return tooLittle({ ...last, needs }, answer);
          const changed = answer.proposals[0];
          if (!changed) throw new ModelFailure(say("Agent nie zwrócił poprawionego zestawu.", "The agent did not return a corrected build."));
          const data = show({ ...last, needs, chosen: target.name, proposals: last.proposals!.map((p) => (p === target ? { ...changed, name: target.name, reasons: changed.reasons as Record<string, string> } : p)), lost: [], question: null });
          const same = KINDS.every((kind) => isDeepStrictEqual(changed.build[kind], target.build[kind]));
          return tell(() => `${same ? say("Agent nie zmienił żadnej części.", "The agent changed no part.") : say("Zmieniłem jeden zestaw.", "I changed one build.")} ${only(data, target.name)}. ${changed.summary}`);
        }
        // After a missing budget or one that was too small, the new message completes the earlier description.
        if (asked.action === "change" || asked.action === "choose") {
          words = `${last.text.slice(0, Math.max(0, MAX_TEXT - text.length - 1))}\n${text}`.trim().slice(0, MAX_TEXT);
          budget ??= last.needs.budget;
        }
      }

      status(say("Odczytuję, czego potrzebujesz.", "Reading what you need."));
      const read = await understand(words, signal, live, budget);
      const { needs } = read;
      const known: ChatState = { text: words, needs, fixed: read.owned, lost: [], question: read.question };
      if (needs.budget === null) {
        const question = read.question ?? inLanguage(language, () => say("Ile możesz wydać?", "How much can you spend?"));
        show({ ...known, question });
        return tell(() => question);
      }
      status(say("Układam dwa zestawy i sprawdzam, czy części do siebie pasują. To trwa zwykle od 20 do 90 sekund.", "Putting together two builds and checking that the parts fit. This usually takes 20 to 90 seconds."));
      const answer = await propose(needs, read.owned, {}, signal, live, language);
      if ("shortage" in answer) return tooLittle(known, answer);
      const data = show({ ...known, proposals: answer.proposals.map((p) => ({ ...p, reasons: p.reasons as Record<string, string> })), lost: answer.lost });
      tell(() => `${say("Gotowe", "Done")}. ${totals(data)}. ${say("Wybierz zestaw na karcie i napisz, co w nim zmienić.", "Choose a build on the card and write what to change in it.")}${answer.lost.length ? ` ${say("Nie powstał", "Not made")}: ${answer.lost.map(buildName).join(", ")}.` : ""}`);
    })),
  });
}
