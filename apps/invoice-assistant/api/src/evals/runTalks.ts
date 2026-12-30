import "reflect-metadata";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { stopTestDatabases } from "database/testing";
import { EVAL_OPTIONS, runEvaluation } from "evals/server";
import { endUsage, evalUsage } from "model-usage";
import { openModel } from "../core/model.ts";
import { talksEval, textsToRate } from "./conversations.ts";
import { talkPromptsHash } from "./prompts.ts";
import { type Rated, ratingPage } from "./rating.ts";
import { type Looked, SAVED, savedCases, savedEval, savedPage } from "./saved.ts";

const root = join(import.meta.dir, "../../..");
const { values } = parseArgs({ args: process.argv.slice(2), options: { ...EVAL_OPTIONS, saved: { type: "boolean" }, model: { type: "string", default: process.env.MODEL ?? "" } } });
const isRun = values["set-baseline"] === undefined;
const model = isRun ? openModel(values.model) : null;
const refuse = (why: string): never => { console.error(why); process.exit(2); };
if (isRun && !model) refuse("Usage: bun run eval:talks --model claude-code:haiku [--group letters] [--case deduct] [--repeat 3] [--held-out] [--saved]\n       bun run eval:talks --set-baseline latest");
if (values.saved && !isRun) refuse("Saved cases may be private, so they have no baseline.");

const open = () => ({ model: model!, spec: values.model });
const page = async (name: string, text: string) => {
  const path = join(root, ".local/evals", `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
  await Bun.write(path, text);
  console.log(`For a person to look at: ${path}`);
};

evalUsage();
if (values.saved) {
  const path = process.env.HUB_CASES?.trim() || refuse("Set HUB_CASES in .env to the hub's file, for example ../hub/.local/cases/invoices.json.");
  const all = await savedCases(resolve(root, path)).catch((error: Error) => refuse(error.message));
  if (!all.length) refuse("The hub has saved no cases of this agent.");
  const looked = new Map<string, Looked>();
  process.exitCode = await runEvaluation(savedEval(all, open, looked), { ...values, group: SAVED }, { root });
  if (looked.size) await page("saved-talks", savedPage([...looked.values()]));
} else {
  const rated = new Map<string, Rated>();
  process.exitCode = await runEvaluation(talksEval(open, await talkPromptsHash(), rated), values, { root });
  const texts = textsToRate.flatMap((id) => rated.get(id) ?? []);
  if (texts.length === textsToRate.length) await page("to-rate", ratingPage(texts, { model: values.model, made: new Date().toISOString().slice(0, 10) }));
}
await endUsage();
await stopTestDatabases();
