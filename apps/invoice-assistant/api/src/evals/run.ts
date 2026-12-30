import { join } from "node:path";
import { parseArgs } from "node:util";
import { EVAL_OPTIONS, runEvaluation } from "evals/server";
import { endUsage, evalUsage } from "model-usage";
import { openModel } from "../core/model.ts";
import { FILES, some } from "./files.ts";
import { idOf, readingEval } from "./reading.ts";

const { values } = parseArgs({ args: process.argv.slice(2), options: { ...EVAL_OPTIONS, files: { type: "string" }, model: { type: "string", default: process.env.MODEL ?? "" } } });
const files = Number(values.files ?? FILES.length);
const model = values["set-baseline"] === undefined ? openModel(values.model) : null;
if (!(files > 0) || (!model && values["set-baseline"] === undefined)) {
  console.error("Usage: bun run eval --model claude-code:haiku [--files 12] [--group scan,faint] [--case 01-text] [--repeat 3]\n       bun run eval --set-baseline latest");
  process.exit(2);
}
evalUsage();
process.exitCode = await runEvaluation(readingEval(() => ({ model: model!, spec: values.model })), { ...values, ...(files < FILES.length && { case: some(files).map(idOf).join(",") }) }, { root: join(import.meta.dir, "../../..") });
await endUsage();
