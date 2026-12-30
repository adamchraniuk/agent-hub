import type { ModelCall } from "agent-models";
import { type Check, marksOf } from "evals";
import { type EvalCase, type Evaluation, hashText } from "evals/server";
import { z } from "zod";
import { detailOf, play } from "./play.ts";
import { forbiddenIn, whose } from "./talkChecks.ts";

/** As the hub writes it from a bad answer (`AgentCase` in apps/hub/src/lib/cases.ts). */
const savedCase = z.object({
  id: z.string(), date: z.iso.date(), text: z.string().min(1), before: z.array(z.object({ role: z.string(), text: z.string() })), last: z.unknown(), wrong: z.string(), answer: z.string(),
});
export type SavedCase = z.infer<typeof savedCase>;

/** The error says where the file is wrong and not what stands in it, because it may be private. */
export async function savedCases(path: string): Promise<SavedCase[]> {
  const file = Bun.file(path);
  if (!(await file.exists())) throw new Error(`No file ${path}.`);
  const { data, error } = z.array(savedCase).safeParse(await file.json().catch(() => null));
  if (!data) throw new Error(`${path} is not a list of cases from the hub: ${error.issues.map(({ path: at }) => at.join(".") || "the file").join(", ")}.`);
  return data;
}

/** The one group. A run narrowed to it cannot become a baseline, which would be in git. */
export const SAVED = "saved";
export interface Looked { saved: SavedCase; answer: string; letter?: { subject: string; body: string } | undefined }
type SavedEvalCase = EvalCase & { saved: SavedCase };

const flat = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/** The hub says what was wrong and not what is right, so code checks only what holds for every answer, and a person looks at the rest. */
export const savedEval = (all: SavedCase[], open: () => { model: ModelCall; spec: string }, looked: Map<string, Looked> = new Map()): Evaluation<SavedEvalCase> => ({
  name: "saved-talks",
  title: "Bad answers saved in the hub",
  command: "bun run eval:talks --saved",
  today: [...new Set(all.map(({ date }) => date))].sort(),
  cases: all.map((saved, at) => ({ id: `saved-${at + 1}`, group: SAVED, title: `Saved case ${at + 1}`, content: hashText(saved.id), saved })),
  calls: () => 2,
  atOnce: 2,
  async open() {
    const { model, spec } = open();
    return {
      model: spec,
      async play({ id, saved }, attempt) {
        const { turns, data } = await play([{ text: saved.text }], model, { id, today: saved.date, last: saved.last ?? null });
        const { said } = turns[0]!;
        const letter = said.message && { subject: said.message.subject, body: said.message.body };
        const check = (id: string, expected: string, pass: boolean): Check => ({ id, expected, pass });
        // Beside a letter or a report the words are always the same ones, so they say nothing about it.
        const same = !said.message && !said.report && flat(said.text) === flat(saved.answer);
        const checks = [
          check("answer", "an answer", said.status === 200 && !said.errors.length && !!said.text),
          check("claims", "nothing that must not be said", !forbiddenIn(`${said.text}\n${letter?.body ?? ""}`).length),
          check("another", "not the same bad answer again", !same),
          data,
          { id: "right", expected: "right in the eyes of a person", pass: true, mark: "a person decides" },
          { id: "words", expected: "whose words", pass: true, mark: whose(said) },
        ];
        if (!attempt) looked.set(id, { saved, answer: said.text || said.errors.join("\n"), letter });
        return { passed: checks.every(({ pass }) => pass), checks, detail: detailOf([{ text: saved.text }], turns) };
      },
    };
  },
  summary(batch) {
    const same = Object.values(batch.scenarios).filter(({ expectations: { another } }) => another && another.passed < another.runs).length;
    return `Code checks only what holds for every answer. Whether the new answers are right, a person decides on the page. The same bad answer again: ${same}. Whose words: ${Object.entries(marksOf(Object.values(batch.scenarios), ["words"])).map(([mark, count]) => `${mark} ${count}`).join("; ")}.`;
  },
});

const quoted = (text: string) => (text.trim() || "(nic)").split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");
/** Private, so it is only for `.local`. */
export const savedPage = (all: Looked[]): string => `${[
  `# Złe odpowiedzi zapisane w hubie: ${all.length}`,
  "Ten plik może mieć prywatną treść i zostaje na tym komputerze. Biuro ma w pomiarze dane pokazowe z dnia rozmowy, więc odpowiedź o fakturach dodanych później może być inna z tego powodu.",
  ...all.map(({ saved: { text, before, wrong, answer: old }, answer, letter }, at) => [
    `## ${at + 1}`,
    ...(before.length ? ["**Wcześniej:**", quoted(before.map((one) => `${one.role === "user" ? "Osoba" : "Agent"}: ${one.text}`).join("\n\n"))] : []),
    "**Pytanie:**", quoted(text), "**Co było źle:**", quoted(wrong), "**Odpowiedź wtedy:**", quoted(old), "**Odpowiedź teraz:**", quoted(answer),
    ...(letter ? ["**Wiadomość teraz:**", quoted(`${letter.subject}\n\n${letter.body}`)] : []),
    "- [ ] Teraz dobrze\n- [ ] Nadal źle",
  ].join("\n\n")),
].join("\n\n---\n\n")}\n`;
