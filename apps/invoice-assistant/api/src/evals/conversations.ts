import type { ModelCall } from "agent-models";
import { type Batch, type BatchScenario, marksOf } from "evals";
import { type EvalCase, type Evaluation } from "evals/server";
import { detailOf, play } from "./play.ts";
import type { Rated } from "./rating.ts";
import { checksOf, patternText } from "./talkChecks.ts";
import { GROUPS, type Talk, TALKS, TODAY } from "./talks.ts";

export type TalkCase = EvalCase & { talk: Talk };

const written = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_, one: unknown) => (one instanceof RegExp ? patternText(one) : one)));
export const CASES: TalkCase[] = TALKS.map((talk) => ({
  id: talk.id, group: talk.group, title: talk.title, ...(talk.heldOut && { heldOut: true }),
  content: written({ turns: talk.turns.map(({ rate: _, ...turn }) => turn), added: talk.added }), talk,
}));

const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
/** By its marks: whose words the person read, in the answers that a model was to write. */
function substitutes(scenarios: BatchScenario[]) {
  const marks = Object.entries(marksOf(scenarios)).filter(([mark]) => mark === "model" || mark.startsWith("refused, "));
  const refused = marks.filter(([mark]) => mark !== "model");
  const sum = (of: typeof marks) => of.reduce((all, [, count]) => all + count, 0);
  return { refused: Object.fromEntries(refused.map(([mark, count]) => [mark.slice("refused, ".length), count])), many: sum(refused), all: sum(marks) };
}
const share = ({ many, all }: { many: number; all: number }) => `${many}/${all}${all ? ` (${Math.round((many / all) * 100)}%)` : ""}`;

export function summary(batch: Batch, baseline?: Batch): string {
  const of = ({ scenarios }: Batch, group?: string) => Object.values(scenarios).filter(({ category }) => !group || category === group);
  const passed = (all: BatchScenario[]) => `${all.reduce((sum, one) => sum + one.passed, 0)}/${all.reduce((sum, one) => sum + one.runs, 0)}`;
  const groups = GROUPS.filter((group) => of(batch, group).length);
  const rowOf = (name: string, group?: string) => row([name, passed(of(batch, group)), share(substitutes(of(batch, group))), ...(baseline ? [passed(of(baseline, group)), share(substitutes(of(baseline, group)))] : [])]);
  const { refused } = substitutes(of(batch));
  const failed = Object.entries(batch.scenarios).flatMap(([id, { expectations }]) => Object.values(expectations).filter(({ passed, runs }) => passed < runs).map(({ expected, passed, runs, actual = [] }) => row([id, expected, `${runs - passed}/${runs}`, actual.join("<br>").replace(/\|/g, "/")])));
  return [
    "A conversation passes when each check of it does. A substitute answer is neither good nor bad: the program refused the words of the model and showed its own.",
    "",
    row(["Group", "Passed", "Substitute answers", ...(baseline ? ["Passed in the baseline", "Substitutes in the baseline"] : [])]), `|---|---|---|${baseline ? "---|---|" : ""}`,
    ...groups.map((group) => rowOf(group, group)), rowOf("**all**"),
    ...(Object.keys(refused).length ? ["", row(["Why the program answered instead", "Answers"]), "|---|---|", ...Object.entries(refused).sort(([, a], [, b]) => b - a).map(([why, count]) => row([why, count]))] : []),
    ...(failed.length ? ["", row(["Conversation", "Failed: message and check", "Runs", "What came instead"]), "|---|---|---|---|", ...failed] : []),
  ].join("\n");
}

/** `rated` gets the texts for a person, from the first run of each conversation and in the order of the cases. */
export const talksEval = (open: () => { model: ModelCall; spec: string }, promptHash?: string, rated: Map<string, Rated> = new Map()): Evaluation<TalkCase> => ({
  name: "talks",
  title: "Conversations",
  command: "bun run eval:talks",
  today: [TODAY],
  cases: CASES,
  /** One to understand the message and one to write, and one more try at a shorter letter. A file alone needs none. */
  calls: ({ talk }) => 2 * talk.turns.filter(({ text }) => text).length + talk.turns.filter(({ expect }) => expect.shorter).length,
  ...(promptHash && { promptHash }),
  atOnce: 2,
  async open() {
    const { model, spec } = open();
    return {
      model: spec,
      async play({ talk }, attempt) {
        const { turns, data } = await play(talk.turns, model, { id: talk.id, today: TODAY, ...(talk.added && { added: talk.added }) });
        const checks = [...turns.flatMap(({ said, around }, at) => checksOf(talk.turns[at]!.expect, said, around, at + 1)), data];
        if (!attempt) for (const [at, turn] of talk.turns.entries()) if (turn.rate) rated.set(`${talk.id} ${at}`, { asked: talk.turns.slice(0, at + 1).map(({ text, adds }) => (adds ? `(dopisane ręcznie do wiadomości: „${adds}”) ${text}` : text)), said: turns[at]!.said });
        return { passed: checks.every(({ pass }) => pass), checks, detail: detailOf(talk.turns, turns) };
      },
    };
  },
  summary,
});

export const textsToRate = TALKS.flatMap(({ id, turns, heldOut }) => turns.flatMap((turn, at) => (turn.rate && !heldOut ? [`${id} ${at}`] : [])));
