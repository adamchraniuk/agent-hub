import { isDeepStrictEqual } from "node:util";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { z } from "zod";
import { hubSkills, withHubSkills } from "../agent/hubSkills";
import { ModelFailure } from "../agent/model";
import { type Note, type Step, throughHub } from "../flow/trace";
import { zl } from "../rules";
import { shownError } from "../server/respond";
import { command, loadCatalog, type Proposals, propose, revise, understand } from "../server/service";
import { loadSkills } from "../skills";
import { KINDS } from "../types";
import { type ChatCards, type ChatState, chatState, inWords, withCards } from "./cards";

const MAX_TEXT = 2000;
const MAX_REQUEST = 600;

export const chatRequest = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  /** The data of the last card that this agent sent in the conversation. */
  last: chatState.nullable(),
  /** The build that the user has selected on the card. */
  selected: z.string().max(80).optional(),
  skills: hubSkills,
});
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; pcBuilds: ChatCards }>;
type Chunk = InferUIMessageChunk<ChatMessage>;

/** One answer in a chat: what is being done, the cards and the text. */
export function chatTurn({ text, last, selected, skills: fromHub }: z.infer<typeof chatRequest>, signal: AbortSignal): ReadableStream<Chunk> {
  return createUIMessageStream<ChatMessage>({
    onError: shownError,
    execute: ({ writer }) => withHubSkills(fromHub, async () => {
      const [catalog, skills] = [await loadCatalog(), await loadSkills()];
      const status = (words: string) => writer.write({ type: "data-status", data: { text: words }, transient: true });
      const live: Note = (step) => writer.write({ type: "data-step", data: throughHub(step), transient: true });
      const say = (words: string) => {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: words });
        writer.write({ type: "text-end", id });
      };
      const show = (state: ChatState): ChatCards => {
        const data = withCards(catalog, skills, state);
        writer.write({ type: "data-pcBuilds", data });
        return data;
      };
      const totals = (data: ChatCards) => data.cards.map((c) => `**${c.name}**: ${c.total}`).join(", ");
      const tooLittle = (known: ChatState, { shortage }: Extract<Proposals, { shortage: unknown }>) => {
        show({ ...known, proposals: undefined, shortage, lost: [], question: null });
        say(`Budżet jest za mały. Najtańszy pasujący zestaw kosztuje ${zl(shortage.price)}, czyli brakuje ${zl(shortage.missing)}. Podaj wyższą kwotę albo zmień wymagania.`);
      };

      const chosen = last?.proposals?.find((p) => p.name === (selected ?? last.chosen)) ?? last?.proposals?.[0];
      let words = text;
      let amount: number | null = null;
      if (last) {
        status("Sprawdzam, czego dotyczy wiadomość.");
        const names = last.proposals?.map((p) => p.name) ?? [];
        const asked = await command({ shown: inWords(withCards(catalog, skills, last), chosen?.name), builds: names }, text, signal, live);
        if (asked.action === "question") return say(asked.answer);
        amount = asked.budget;

        const target = last.proposals?.find((p) => p.name === asked.build) ?? chosen;
        if (asked.action === "choose" && target && last.proposals) {
          const data = show({ ...last, chosen: target.name });
          return say(`Wybrany: ${totals({ ...data, cards: data.cards.filter((c) => c.name === target.name) })}. Zmiany będą dotyczyć tego zestawu. Zakupów nie robię, lista części jest na karcie.`);
        }
        if (asked.action === "change" && target) {
          status(`Poprawiam zestaw „${target.name}”. To trwa zwykle od 20 do 90 sekund.`);
          const needs = { ...last.needs, ...(amount !== null && { budget: amount }) };
          const answer = await revise(needs, last.fixed, {}, target.build, target.name, text.slice(0, MAX_REQUEST), signal, live);
          if ("shortage" in answer) return tooLittle({ ...last, needs }, answer);
          const changed = answer.proposals[0];
          if (!changed) throw new ModelFailure("Agent nie zwrócił poprawionego zestawu.");
          const data = show({ ...last, needs, chosen: target.name, proposals: last.proposals!.map((p) => (p === target ? { ...changed, name: target.name, reasons: changed.reasons as Record<string, string> } : p)), lost: [], question: null });
          const same = KINDS.every((kind) => isDeepStrictEqual(changed.build[kind], target.build[kind]));
          return say(`${same ? "Agent nie zmienił żadnej części." : "Zmieniłem jeden zestaw."} ${totals({ ...data, cards: data.cards.filter((c) => c.name === target.name) })}. ${changed.summary}`);
        }
        // After a missing budget or one that was too small, the new message completes the earlier description.
        if (asked.action === "change" || asked.action === "choose") words = `${last.text}\n${text}`.slice(-MAX_TEXT);
      }

      status("Odczytuję, czego potrzebujesz.");
      const read = await understand(words.slice(-MAX_TEXT), signal, live);
      const needs = { ...read.needs, ...(amount !== null && { budget: amount }) };
      const known: ChatState = { text: words, needs, fixed: read.owned, lost: [], question: read.question };
      if (needs.budget === null) {
        const question = read.question ?? "Ile możesz wydać?";
        show({ ...known, question });
        return say(question);
      }
      status("Układam dwa zestawy i sprawdzam, czy części do siebie pasują. To trwa zwykle od 20 do 90 sekund.");
      const answer = await propose(needs, read.owned, {}, signal, live);
      if ("shortage" in answer) return tooLittle(known, answer);
      const data = show({ ...known, proposals: answer.proposals.map((p) => ({ ...p, reasons: p.reasons as Record<string, string> })), lost: answer.lost });
      say(`Gotowe. ${totals(data)}. Wybierz zestaw na karcie i napisz, co w nim zmienić.${answer.lost.length ? ` Nie powstał: ${answer.lost.join(", ")}.` : ""}`);
    }),
  });
}
