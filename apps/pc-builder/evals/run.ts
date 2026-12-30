import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { endUsage, evalUsage } from "model-usage";
import { cost } from "@/lib/catalog";
import { NothingFits, proposeBuild, shortage, VARIANTS } from "@/lib/agent/build";
import { type Purpose, resolveCall } from "@/lib/agent/model";
import { readNeeds } from "@/lib/agent/needs";
import type { Quality } from "@/lib/quality";
import { broken, checkBuild } from "@/lib/rules";
import { loadCatalog } from "@/lib/server/service";
import { loadSkills } from "@/lib/skills";
import type { Kind, Needs } from "@/lib/types";
import { fakeCall } from "@/testing/fakeModel";

interface Case {
  text: string;
  needs: Partial<Needs>;
  owned?: Kind[];
  short?: boolean;
  question?: boolean;
}
const { values: args } = parseArgs({ options: { model: { type: "string", default: "claude-code:haiku" } } });
const spec = args.model!;
evalUsage();
const callFor = (purpose: Purpose) => (spec === "fake:demo" ? fakeCall : resolveCall(spec, process.env, purpose));
const asksNeeds = callFor("needs");
const asksBuild = callFor("build");
const cases = JSON.parse(await readFile(join(import.meta.dir, "cases.json"), "utf8")) as Case[];
const catalog = await loadCatalog();
const skills = await loadSkills();

async function play(c: Case) {
  const started = performance.now();
  const wrong: string[] = [];
  const notes: string[] = [];
  let corrections = 0;
  let builds = 0;
  let good = 0;
  let budget: number | null = null;
  let cheapest: number | null = null;
  const prices: number[] = [];
  try {
    const { needs, owned, question } = await readNeeds(asksNeeds, catalog, c.text);
    for (const [key, value] of Object.entries(c.needs)) if (needs[key as keyof Needs] !== value) wrong.push(`${key}: ${needs[key as keyof Needs]}, expected ${value}`);
    budget = needs.budget;
    const kinds = Object.keys(owned).sort().join();
    if (kinds !== (c.owned ?? []).toSorted().join()) wrong.push(`owned: ${kinds || "none"}`);
    if (!!c.question !== !!question) wrong.push(question ? "asked without a reason" : "did not ask");
    const skill = skills.find((s) => s.id === needs.use)!;
    let short = null;
    try {
      short = shortage(catalog, owned, needs, skill);
    } catch (error) {
      if (!(error instanceof NothingFits)) throw error;
      notes.push("nothing in the catalogue fits");
      if (!c.short) wrong.push("no build is possible");
    }
    if (short) {
      cheapest = short.price;
      notes.push(`cheapest build ${short.price} zł`);
    }
    if (!!c.short !== (!!short || notes.length > 0)) wrong.push(short ? "budget judged too small" : "budget judged enough");
    if (!notes.length) {
      builds = VARIANTS.length;
      const runs = await Promise.all(VARIANTS.map((variant) => proposeBuild(asksBuild, { catalog, needs, fixed: owned, skill, variant })));
      for (const run of runs) {
        const failed = broken(checkBuild(catalog, run.build, needs, skill.minimums));
        corrections += run.corrections;
        if (!failed.length) good++;
        else wrong.push(`${run.name}: ${failed.map((r) => `${r.id} (${r.detail})`).join("; ")}`);
        const price = cost(catalog, run.build);
        if (price !== null) prices.push(price);
        notes.push(`${price} zł`);
      }
    }
  } catch (error) {
    wrong.push(error instanceof Error ? error.message : String(error));
  }
  return { c, wrong, notes, corrections, builds, good, budget, cheapest, prices, seconds: Math.round((performance.now() - started) / 1000) };
}

const results: Awaited<ReturnType<typeof play>>[] = [];
const queue = [...cases];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) results.push(await play(c));
}));
results.sort((a, b) => cases.indexOf(a.c) - cases.indexOf(b.c));
const sum = (f: (r: (typeof results)[number]) => number) => results.reduce((n, r) => n + f(r), 0);
const report = `# Agent eval

${new Date().toISOString().slice(0, 10)}, model ${spec}, one run per case. A build is good when no checked rule is broken and it is within the budget.

- Cases without a mistake: **${results.filter((r) => !r.wrong.length).length} of ${results.length}**
- Good builds: **${sum((r) => r.good)} of ${sum((r) => r.builds)}**, corrections per build: ${(sum((r) => r.corrections) / Math.max(1, sum((r) => r.builds))).toFixed(1)}
- Longest case: ${Math.max(...results.map((r) => r.seconds))} s

| Description | Result | Outcome |
|---|---|---|
${results.map((r) => `| ${r.c.text} | ${r.wrong.length ? r.wrong.join("<br>") : "ok"} | ${r.notes.join(", ")}, ${r.seconds} s |`).join("\n")}
`;
console.log(report);
if (spec !== "fake:demo") {
  const quality: Quality = {
    date: new Date().toISOString().slice(0, 10), model: spec,
    cases: results.map(({ c, wrong, budget, prices, good, corrections, cheapest, seconds }) => ({ text: c.text, wrong, budget, prices, good, corrections, cheapest, seconds })),
  };
  await writeFile(join(import.meta.dir, "results.json"), `${JSON.stringify(quality, null, 1)}\n`);
  await writeFile(join(import.meta.dir, "results.md"), report);
}
await endUsage();
