import { join } from "node:path";
import { parseArgs } from "node:util";
import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { stopTestDatabases } from "database/testing";
import { type Batch, type BatchScenario, type Check, marksOf } from "evals";
import { EVAL_OPTIONS, type EvalCase, type Evaluation, hashText, NotRun, runEvaluation, stableJson } from "evals/server";
import { asUsage, endUsage, evalUsage } from "model-usage";
import { z } from "zod";
import { ANSWERS, type Books } from "../agent/answers.ts";
import { known, NO_FILTERS, type Question, question, readQuestion, SYSTEM, type Wanted } from "../agent/question.ts";
import { ContentsService } from "../contents/contents.service.ts";
import { wordsOf } from "../contents/words.ts";
import { openModel } from "../core/model.ts";
import { FindingsService } from "../findings/findings.service.ts";
import { InvoicesService } from "../invoices/invoices.service.ts";
import { GROUPS, type Message, MESSAGES, type Reading } from "./messages.ts";
import { clock, openOffice, OWNER, TODAY } from "./office.ts";

const FIRST = 5;
type Field = Exclude<keyof Question, "search">;
const MAIN = ["wants", "company", "month"] as const satisfies Field[];
/** Besides the main ones, the fields that the answer to each intent depends on. The others change nothing, so they are not judged. */
const USED: Record<Wanted, Field[]> = {
  findings: ["partner"],
  sums: ["direction", "by", "category", "partner"],
  invoices: ["direction", "category", "partner", "number", "state"],
  contents: ["direction", "partner", "number", "state"],
  report: [],
  message: ["partner", "finding"],
  send: [],
  decision: ["direction", "category", "partner", "number"],
  tax: [],
  other: [],
};
const FIELDS = {
  wants: "intent", company: "company", month: "month", direction: "costs or sales", by: "grouping", category: "category", partner: "partner", number: "invoice number", state: "state", finding: "kind of finding",
  place: `right Invoice in the first ${FIRST} Passages`, absence: "the words name what is not there",
} as const;
type Judged = keyof typeof FIELDS;

const readingsOf = ({ means }: Message) => (Array.isArray(means) ? means : [means]);
const usedBy = ({ wants, company }: Reading): Field[] => [...MAIN, ...(company === "unknown" ? [] : USED[wants])];
const loose = (value: string) => value.toLowerCase().replace(/\s/g, "");
const allowed = (reading: Reading, field: Field) => [reading[field] ?? null].flat() as (string | null)[];

function checkOf(field: Field, got: string | null, right: (string | null)[]): Check {
  const pass = right.some((one) => (one === null || got === null ? one === got : loose(one) === loose(got)));
  const mark = pass ? "right" : got === null ? "missing" : right.every((one) => one === null) ? "too much" : "wrong";
  return { id: field, expected: FIELDS[field], pass, mark, ...(!pass && { actual: `${got ?? "nothing"} instead of ${right.map((one) => one ?? "nothing").join(" or ")}` }) };
}

const right = (checks: Check[]) => checks.filter(({ pass }) => pass).length;
const isMain = ({ id }: Check) => (MAIN as readonly string[]).includes(id);
const isUnderstood = (checks: Check[]) => checks.filter(isMain).every(({ pass }) => pass);

/** Against the reading that fits best, when a message may be taken in more ways. */
export function fieldChecks(asked: Question | null, message: Message): Check[] {
  const readings = readingsOf(message);
  if (!asked) return usedBy(readings[0]!).map((field) => ({ id: field, expected: FIELDS[field], pass: false, mark: "no answer" }));
  const each = readings.map((reading) => usedBy(reading).map((field) => checkOf(field, asked[field], allowed(reading, field))));
  return each.reduce((best, one) => (right(one.filter(isMain)) - right(best.filter(isMain)) || right(one) / one.length - right(best) / best.length) > 0 ? one : best);
}

/** The numbers of the Invoices of the Passages that the answering model would get, in their order. Null when the program would not search. */
async function searched(asked: Question, books: Books): Promise<string[] | null> {
  if (asked.wants !== "contents" || asked.company === "unknown") return null;
  return (await ANSWERS.contents(asked, books)).found?.given.map(({ invoice }) => invoice.number) ?? [];
}

function searchCheck({ right, asks }: Message, asked: Question | null, found: string[] | null): Check[] {
  if (right) {
    const place = (found ?? []).findIndex((number) => right.test(number)) + 1;
    return [{ id: "place", expected: FIELDS.place, pass: place > 0 && place <= FIRST, mark: !found ? "not searched" : place ? `place ${place}` : "not found", actual: `words: ${JSON.stringify(asked?.search ?? null)}` }];
  }
  if (asks) {
    const names = !!found && asks.test(wordsOf((asked?.search ?? []).flat().join(" ")).join(" "));
    return [{ id: "absence", expected: FIELDS.absence, pass: names, mark: !found ? "not searched" : !names ? "other words" : found.length ? "passages to refuse" : "nothing found", actual: `words: ${JSON.stringify(asked?.search ?? null)}` }];
  }
  return [];
}

async function openBooks(): Promise<{ books: Books; close: () => Promise<void> }> {
  const { db, audit, offices, originals } = await openOffice();
  const findings = new FindingsService(db, clock, offices);
  const contents = new ContentsService(db, originals);
  const service = new InvoicesService(db, clock, offices, findings, originals, audit);
  const { invoices } = await service.list(OWNER, {});
  return {
    books: {
      office: await offices.show(OWNER), invoices, findings: (await findings.list(OWNER, {})).findings, today: TODAY,
      open: (id) => service.one(OWNER, id),
      search: (ids, things) => contents.search(OWNER, ids, things),
      everything: (ids) => contents.everything(OWNER, ids),
      report: async () => null,
      unsent: async () => null,
    },
    close: () => db.close(),
  };
}

type MessageCase = EvalCase & { message: Message };
const CASES: MessageCase[] = GROUPS.flatMap((group) => MESSAGES[group].map((message) => {
  const { id, text, heldOut, right, asks, previous, means } = message;
  return { id, group, title: previous ? `${text} (after: ${Object.values(previous).join(", ")})` : text, content: { text, previous, means, right: right?.source, asks: asks?.source }, heldOut, message };
}));

const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
const table = ([head, ...rows]: string[][]) => [row(head!), row(head!.map(() => "---")), ...rows.map(row)].join("\n");

function summary(batch: Batch, baseline?: Batch): string {
  const measured = Object.values(batch.scenarios).filter(({ runs }) => runs);
  const groups = GROUPS.filter((group) => measured.some(({ category }) => category === group));
  const of = (group: string) => measured.filter(({ category }) => category === group);
  const understood = (all: BatchScenario[]) => `${all.reduce((sum, { passed }) => sum + passed, 0)}/${all.reduce((sum, { runs }) => sum + runs, 0)}`;
  const field = (all: BatchScenario[], id: Judged) => {
    const tallies = all.flatMap(({ expectations }) => expectations[id] ?? []);
    const runs = tallies.reduce((sum, one) => sum + one.runs, 0);
    return runs ? `${tallies.reduce((sum, one) => sum + one.passed, 0)}/${runs}` : "";
  };
  const judged = (Object.keys(FIELDS) as Judged[]).filter((id) => field(measured, id));
  const before = baseline && Object.values(baseline.scenarios);
  const [places, absences] = [marksOf(measured, ["place"]), marksOf(measured, ["absence"])];
  const wrong = measured.flatMap(({ title, expectations }) => Object.values(expectations).filter(({ passed, runs }) => passed < runs)
    .map(({ expected, runs, passed, marks = {}, actual = [] }) => [title, expected, `${runs - passed}/${runs}`, actual.join("<br>") || Object.keys(marks).join(", ")].map((cell) => cell.replace(/\|/g, "/"))));
  return [
    `**Intent, company and month all right: ${understood(measured)}**${before ? ` (baseline: ${understood(before)})` : ""}. This decides whether a run passes. The other fields are judged only where the answer of the program depends on them.`,
    "",
    table([["Right", ...groups, "all"], ["**intent, company, month**", ...groups.map((group) => understood(of(group))), understood(measured)], ...judged.map((id) => [FIELDS[id], ...groups.map((group) => field(of(group), id)), field(measured, id)])]),
    ...(Object.keys(places).length ? ["", `Search with the words of the model: the right Invoice is in the first ${FIRST} Passages for ${field(measured, "place")}${before ? ` (baseline: ${field(before, "place") || "none"})` : ""}, first for ${places["place 1"] ?? 0}.`] : []),
    ...(Object.keys(absences).length ? ["", `Questions that no document answers: the words name what is asked about for ${field(measured, "absence")}. Nothing was found for ${absences["nothing found"] ?? 0}, and for ${absences["passages to refuse"] ?? 0} the next step gets Passages that it has to refuse.`] : []),
    ...(wrong.length ? ["", table([["Message", "Field", "Wrong runs", "Read"], ...wrong])] : []),
  ].join("\n");
}

export const understandingEval = (open: () => { model: ModelCall; spec: string }): Evaluation<MessageCase> => ({
  name: "questions",
  title: "Understanding of questions",
  command: "bun run eval:questions",
  today: [TODAY],
  cases: CASES,
  calls: () => 1,
  promptHash: hashText(stableJson({ system: SYSTEM, form: z.toJSONSchema(question) })),
  atOnce: 4,
  async open() {
    const { model, spec } = open();
    const { books, close } = await openBooks();
    const { office: { companies, months }, invoices, today } = books;
    return {
      model: spec,
      close,
      async play({ message }) {
        const previous = message.previous ? { ...NO_FILTERS, ...message.previous } : null;
        let raw: Question | null = null;
        try {
          raw = (await asUsage({ purpose: "question" }, () => readQuestion(model, message.text, { today, companies, months, invoices, previous, sent: null }))).value;
        } catch (error) {
          if (error instanceof ProviderFailure) throw new NotRun(error.message);
          if (!(error instanceof ModelFailure)) throw error;
        }
        const asked = raw && known(raw, { companies, invoices }, message.text);
        const found = asked && await searched(asked, books);
        const checks = [...fieldChecks(asked, message), ...searchCheck(message, asked, found)];
        return { passed: isUnderstood(checks), checks, detail: { raw, asked, found } };
      },
    };
  },
  summary,
});

if (import.meta.main) {
  const { values } = parseArgs({ args: process.argv.slice(2), options: { ...EVAL_OPTIONS, model: { type: "string", default: process.env.MODEL ?? "" } } });
  const model = values["set-baseline"] === undefined ? openModel(values.model) : null;
  if (!model && values["set-baseline"] === undefined) {
    console.error("Usage: bun run eval:questions --model claude-code:haiku [--group months,pairs] [--case shorter] [--repeat 3] [--held-out]\n       bun run eval:questions --set-baseline latest");
    process.exit(2);
  }
  evalUsage();
  process.exitCode = await runEvaluation(understandingEval(() => ({ model: model!, spec: values.model })), values, { root: join(import.meta.dir, "../../..") });
  await stopTestDatabases();
  await endUsage();
}
