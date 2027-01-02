import { join } from "node:path";
import { parseArgs } from "node:util";
import { stopTestDatabases } from "database/testing";
import { type Batch, type Check, marksOf } from "evals";
import { EVAL_OPTIONS, type EvalCase, type Evaluation, runEvaluation } from "evals/server";
import { ContentsService } from "../contents/contents.service.ts";
import { wordsToFind } from "../contents/words.ts";
import { openOffice, OWNER, TODAY } from "./office.ts";
import { type EvalQuestion, QUESTIONS } from "./questions.ts";

const FIRST = 5;
const WAYS = { model: "words with their forms, as a model gives them", message: "only the words of the message" } as const;
type Way = keyof typeof WAYS;

type QuestionCase = EvalCase & { question: EvalQuestion };

async function openSearch() {
  const { db, companies, originals } = await openOffice();
  const invoices = await db.all<{ id: string; number: string; companyId: string }>(`SELECT id, number, company_id AS "companyId" FROM invoices WHERE owner = $1`, [OWNER]);
  const contents = new ContentsService(db, originals);

  return {
    /** The numbers of the Invoices of the Passages that were found, from the best. */
    async find({ company }: EvalQuestion, things: string[][]): Promise<string[]> {
      const where = invoices.filter(({ companyId }) => !company || companyId === companies.find(({ name }) => name === company)!.id);
      const found = await contents.search(OWNER, where.map(({ id }) => id), things);
      return found.map(({ invoiceId }) => invoices.find(({ id }) => id === invoiceId)!.number);
    },
    close: () => db.close(),
  };
}

function summary(batch: Batch, baseline?: Batch): string {
  const count = ({ scenarios }: Batch, way: Way) => {
    const [all, marks] = [Object.values(scenarios), marksOf(Object.values(scenarios), [way])];
    const within = Object.entries(marks).reduce((sum, [mark, runs]) => sum + (Number(/^place (\d+)$/.exec(mark)?.[1] ?? Infinity) <= FIRST ? runs : 0), 0);
    return `${within}/${all.reduce((sum, { runs }) => sum + runs, 0)}, first: ${marks["place 1"] ?? 0}`;
  };
  const now = Object.entries(WAYS).map(([way, name]) => `| ${name} | ${count(batch, way as Way)} |${baseline ? ` ${count(baseline, way as Way)} |` : ""}`);
  const placed = ({ expectations }: Batch["scenarios"][string], way: Way) => Object.keys(expectations[way]?.marks ?? {}).join(", ");
  const later = Object.values(batch.scenarios).filter((one) => one.runs && Object.keys(WAYS).some((way) => placed(one, way as Way) !== "place 1"));
  return [
    `The right Invoice in the first ${FIRST} Passages. A question passes with the words as a model gives them.`,
    "",
    `| Words | Found |${baseline ? " Baseline |" : ""}`, `|---|---|${baseline ? "---|" : ""}`, ...now,
    ...(later.length ? ["", "| Not in the first place | As a model gives them | Words of the message |", "|---|---|---|", ...later.map((one) => `| ${one.title} | ${placed(one, "model")} | ${placed(one, "message")} |`)] : []),
  ].join("\n");
}

export const searchEval: Evaluation<QuestionCase> = {
  name: "search",
  title: "Search in the contents",
  command: "bun run eval:search",
  today: [TODAY],
  deterministic: true,
  cases: QUESTIONS.map((question) => ({ id: question.id, group: question.about, title: question.text, content: { ...question, right: question.right.source }, question })),
  calls: () => 0,
  async open() {
    const { find, close } = await openSearch();
    return {
      model: "none",
      close,
      async play({ question }) {
        const found = { model: await find(question, question.search), message: await find(question, wordsToFind(question.text)) };
        const checks = (Object.keys(WAYS) as Way[]).map((way): Check => {
          const place = found[way].findIndex((number) => question.right.test(number)) + 1;
          return { id: way, expected: WAYS[way], pass: place > 0 && place <= FIRST, mark: place ? `place ${place}` : "not found" };
        });
        return { passed: checks[0]!.pass, checks, detail: found };
      },
    };
  },
  summary,
};

if (import.meta.main) {
  const { values } = parseArgs({ args: process.argv.slice(2), options: EVAL_OPTIONS });
  process.exitCode = await runEvaluation(searchEval, values, { root: join(import.meta.dir, "../../..") });
  await stopTestDatabases();
}
