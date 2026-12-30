import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { endUsage, evalUsage } from "model-usage";
import { budget, evalExtraction, evalLayout, type LayoutCase, runJobs, summary } from "@/lib/agent/eval";
import { resolveCall } from "@/lib/agent/model";
import { type Extraction, verifyExtraction, zoningFromGeneralPlan } from "@/lib/agent/zoning";
import { DEMO_PARCELS } from "@/lib/demo";
import { loadSkills } from "@/lib/skills";
import type { Zoning } from "@/lib/types";
import { demoCard } from "@/testing/demo";
import { fakeCall } from "@/testing/fakeModel";
import config from "./config.json";

const { values: args } = parseArgs({ options: { runs: { type: "string" }, limit: { type: "string" }, model: { type: "string", multiple: true } } });
const runs = Number(args.runs ?? config.runs);
const limit = Number(args.limit ?? config.limitUsd);
if (!(Number.isInteger(runs) && runs > 0 && limit > 0)) throw new Error("--runs and --limit must be positive numbers.");

evalUsage();
const FIXTURES = join(import.meta.dir, "..", "fixtures");
const json = async <T>(path: string) => JSON.parse(await readFile(join(FIXTURES, path), "utf8")) as T;

const FAKE = { spec: "fake:demo", inputPerMillion: 0, outputPerMillion: 0 };
/** Paid by the subscription, so the cost limit does not apply. */
const SUBSCRIPTION = ["opus", "sonnet", "haiku"].map((name) => ({ spec: `claude-code:${name}`, inputPerMillion: 0, outputPerMillion: 0 }));
const known = [...config.models, ...SUBSCRIPTION, FAKE];
const models = (args.model ?? config.models.map((m) => m.spec)).map((spec) => {
  const model = known.find((m) => m.spec === spec);
  if (!model) throw new Error(`Add ${spec} with its prices to evals/config.json first.`);
  return { ...model, call: spec === FAKE.spec ? fakeCall : resolveCall(spec, process.env) };
});

const RESOLUTIONS: Record<string, string> = { "0790": "2025-823-akt", "0770": "2025-4292-akt", "0727": "2020-1615-akt" };
const USES: Record<string, string> = { "D.W.1602.U,MN": "inne usługi, bez handlu i biur" };
const pagesOf = (plan: string) => json<string[]>(`resolutions/${RESOLUTIONS[plan]}.json`);

const skills = await loadSkills();
const layoutCases: LayoutCase[] = [];
for (const { id, skill: suited } of DEMO_PARCELS) {
  const card = demoCard(id);
  let zoning: Zoning;
  if (card.localPlan) {
    const { plan, zone } = card.localPlan;
    zoning = verifyExtraction(await json<Extraction>(`zoning/${plan}-${zone}.json`), await pagesOf(plan));
  } else {
    zoning = zoningFromGeneralPlan(card.generalPlan);
    zoning.values.parkingPerDwelling = 1;
  }
  zoning.confirmed = true;
  const allowsHouses = suited !== "small-service" || /\bMN\b/.test(card.localPlan?.zone ?? "");
  const allowsServices = !allowsHouses || /\bU\b/.test(card.localPlan?.zone ?? "");
  for (const skill of skills.filter((s) => s.rules.use !== "garden")) layoutCases.push({ card, zoning, skill, refuse: skill.id === "small-service" ? !allowsServices : !allowsHouses });
}
const zones = await Promise.all((await readdir(join(FIXTURES, "zoning"))).map(async (file) => {
  const [, plan, zone] = /^(\d+)-(.+)\.json$/.exec(file)!;
  return { zone: zone!, pages: await pagesOf(plan!), expected: await json<Extraction>(`zoning/${file}`) };
}));

const { state, guard } = budget(limit);
const sections: string[] = [];
const rows: string[] = [];
for (const model of models) {
  const before = state.spent;
  const call = guard(model.call, model);
  const jobs = Array.from({ length: runs }, (_, run) => [
    ...layoutCases.map((c) => () => evalLayout(call, c, run)),
    ...zones.map((z) => () => evalExtraction(call, z.zone, USES[z.zone] ?? "nie podano", z.pages, z.expected)),
  ]).flat();
  const { outcomes, skipped } = await runJobs(jobs, config.parallel);
  const s = summary(outcomes);
  rows.push(`| ${model.spec} | ${s.layouts} | ${s.firstTry} | ${s.corrections} | ${s.refusals} | ${s.extraction} | $${(state.spent - before).toFixed(2)} | ${skipped} |`);
  const bad = outcomes.filter((o) => !o.ok);
  sections.push(`## ${model.spec}\n\n${bad.length ? bad.map((o) => `- ${o.parcel}, ${o.task}: ${o.detail}`).join("\n") : "Every finished case passed."}`);
}
const report = `# Agent eval

${new Date().toISOString().slice(0, 10)}, ${runs} runs per case, cost limit $${limit}. "Layouts" counts layouts that meet every checked rule.

| Model | Layouts | Without corrections | Mean corrections | Refusals | Zoning values | Cost | Not run |
|---|---|---|---|---|---|---|---|
${rows.join("\n")}

${sections.join("\n\n")}
`;
console.log(report);
if (!models.some((m) => m.spec === FAKE.spec)) await writeFile(join(import.meta.dir, "results.md"), report);
await endUsage();
