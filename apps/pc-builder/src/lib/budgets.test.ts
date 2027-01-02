import { expect, test } from "bun:test";
import { join } from "node:path";
import { build, minimums, needs, PARTS, worth } from "@/testing/parts";
import { budgetsOf } from "./budgets";
import { cost, isOwned, partsOf } from "./catalog";
import { cheapestBuild } from "./cheapest";
import { broken, checkBuild } from "./rules";
import { loadSkills } from "./skills";
import { trialOf } from "./trial";
import { type Build, type Fixed, KINDS, type Needs, type Part, RESOLUTIONS, USES } from "./types";

const catalog = (await Bun.file(join(import.meta.dir, "../../catalog/parts.json")).json()) as Part[];
const skills = await loadSkills();
const skillOf = (use: string) => skills.find(({ id }) => id === use)!;
const free = { minimums, worth };
const changed = (one: Build, other: Build) => KINDS.filter((kind) => JSON.stringify(one[kind]) !== JSON.stringify(other[kind]));

function random(seed: number) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  return { next, pick: <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]! };
}
/** A build that fits, with a few parts changed at random, so it may also break a rule. */
function sample(seed: number) {
  const { next, pick } = random(seed);
  const wanted: Needs = needs({ use: pick(USES), resolution: pick(RESOLUTIONS), quiet: next() > 0.7, wifi: next() > 0.7, budget: null });
  const own = { ...cheapestBuild(catalog, {}, wanted, skillOf(wanted.use).minimums)!.build };
  for (const kind of KINDS) if (next() > 0.6) own[kind] = { id: pick(catalog.filter((p) => p.kind === kind && p.price !== null)).id, owned: next() > 0.8 };
  const fixed: Fixed = Object.fromEntries(KINDS.filter((kind) => own[kind] && next() > 0.8).map((kind) => [kind, own[kind]!]));
  const spent = cost(catalog, own)!;
  return { own, fixed, needs: { ...wanted, budget: Math.round((spent * (0.8 + next() * 0.6)) / 100) * 100 } };
}

test("on the real catalogue every offered build keeps the person's parts, the budget and the rules, and more money is never worse", async () => {
  let offers = 0;
  let leftMuch = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { own, fixed, needs: wanted } = sample(seed * 7919);
    const skill = skillOf(wanted.use);
    const { steps, start, better } = (await budgetsOf(catalog, own, fixed, wanted, skill))!;
    const broke = (one: Build) => broken(checkBuild(catalog, one, { ...wanted, budget: null }, skill.minimums)).map(({ id }) => id);
    const accepted = broke(own);
    expect(steps[start]!.build).toBe(own);
    expect(steps.map(({ budget }) => budget)).toEqual(steps.map(({ budget }) => budget).toSorted((a, b) => a - b));
    const all = steps.toSpliced(start + 1, 0, ...(better ? [{ budget: steps[start]!.budget, build: better }] : []));
    if (better) leftMuch++;
    const ladder = all.flatMap(({ build: one }) => (one ? [partsOf(catalog, one)] : []));
    for (const [at, now] of ladder.entries()) {
      const before = ladder[at - 1];
      if (!before) continue;
      for (const kind of ["cpu", "gpu"] as const) expect([seed, at, kind, (now[kind]?.grades?.[wanted.use] ?? 0) >= (before[kind]?.grades?.[wanted.use] ?? 0)]).toEqual([seed, at, kind, true]);
      for (const kind of ["ram", "storage"] as const) expect([seed, at, kind, (now[kind]?.capacity ?? 0) >= (before[kind]?.capacity ?? 0)]).toEqual([seed, at, kind, true]);
    }
    for (const { budget, build: one } of all) {
      if (!one || one === own) continue;
      offers++;
      expect([seed, budget, cost(catalog, one)! <= budget]).toEqual([seed, budget, true]);
      expect([seed, budget, broke(one).filter((id) => !accepted.includes(id))]).toEqual([seed, budget, []]);
      for (const kind of changed(own, one)) expect([seed, budget, kind, kind in fixed || isOwned(own[kind])]).toEqual([seed, budget, kind, false]);
    }
  }
  expect(offers).toBeGreaterThan(200);
  expect(leftMuch).toBeGreaterThan(5);
}, 60_000);

test("no part is bought that the use does not need", async () => {
  for (const use of USES) for (const resolution of RESOLUTIONS) {
    const wanted = needs({ use, resolution, budget: 12_000 });
    const skill = skillOf(use);
    const own = cheapestBuild(catalog, {}, wanted, skill.minimums)!.build;
    const { steps, start } = (await budgetsOf(catalog, own, {}, wanted, skill))!;
    const before = partsOf(catalog, own);
    for (const { build: one } of steps.slice(start)) {
      const { gpu, ram, storage } = partsOf(catalog, one!);
      if (gpu?.id !== before.gpu?.id) expect(gpu!.grades![use]).toBeLessThanOrEqual(skill.worth.enough.gpu[resolution] ?? 0);
      if (ram!.id !== before.ram!.id) expect(ram!.capacity).toBeLessThanOrEqual(skill.worth.enough.ramGb);
      if (storage!.id !== before.storage!.id) expect(storage!.capacity).toBeLessThanOrEqual(skill.worth.enough.storageGb);
    }
  }
}, 60_000);

test("the same budget gives the person's own build, also when it costs more than the budget", async () => {
  const own = build();
  const spent = cost(PARTS, own)!;
  const over = (await budgetsOf(PARTS, own, {}, needs({ budget: spent - 300 }), free))!;
  expect([over.steps[over.start]!.build, over.steps[over.start]!.budget >= spent]).toEqual([own, true]);
  const exact = (await budgetsOf(PARTS, own, {}, needs({ budget: spent }), free))!;
  expect(exact.steps[exact.start]).toEqual({ budget: spent, build: own });
});

test("below the cheapest build there is none, and the trial says it and offers nothing", async () => {
  const own = build();
  const wanted = needs({ budget: 7000 });
  const { trial } = (await trialOf(PARTS, { ...skillOf("gaming"), minimums, worth }, wanted, {}, { name: "Mój", build: own, reasons: {} }))!;
  const none = trial.steps.filter(({ build: one }) => one === null);
  expect(none.length).toBeGreaterThan(0);
  for (const step of none) expect([step.offered, step.title]).toEqual([false, "Za mało na taki komputer"]);
  expect(none[0]!.detail).toMatch(/kosztuje [\d ]+ zł/);
  expect(trial.steps[trial.start]!.offered).toBe(false);
});

test("a pinned part stays when a change would pay, and a changed price counts at once", async () => {
  const own = build();
  const wanted = needs({ budget: 7000, resolution: "1440p" });
  const top = async (fixed: Fixed, parts = PARTS) => (await budgetsOf(parts, own, fixed, wanted, free))!.steps.at(-1)!.build!;
  expect(changed(own, await top({ storage: own.storage! }))).not.toContain("storage");
  const priced = (id: string, price: number | null) => PARTS.map((p) => (p.id === id ? { ...p, price } : p)) as Part[];
  const cheap = (await budgetsOf(priced("gpu", 1000), own, {}, wanted, free))!;
  expect(cost(priced("gpu", 1000), own)).toBe(cost(PARTS, own)! - 1500);
  expect(cheap.steps[0]!.budget).toBeLessThan((await budgetsOf(PARTS, own, {}, wanted, free))!.steps[0]!.budget);
  expect(await budgetsOf(priced("gpu", null), own, {}, wanted, free)).toBeNull();
});

test("a build that leaves much money has a better one for the same budget, and one that leaves little has none", async () => {
  const skill = skillOf("gaming");
  const own = cheapestBuild(catalog, {}, needs({ budget: 12_000, resolution: "1440p" }), skill.minimums)!.build;
  const spent = cost(catalog, own)!;
  const tried = async (build: Build, budget: number | null) => (await trialOf(catalog, skill, needs({ budget, resolution: "1440p" }), {}, { name: "Mój", build, reasons: {} }))!;
  const { trial, offers } = await tried(own, 12_000);
  const better = trial.builds[trial.better!.build]!;
  const offer = offers.find(({ budget, seen }) => budget === 12_000 && seen === better.seen)!;
  expect([trial.steps[trial.start]!.offered, trial.builds[trial.steps[trial.start]!.build!]!.changed]).toEqual([false, []]);
  expect(cost(catalog, offer.build)!).toBeLessThanOrEqual(12_000);
  expect(better.gains.length).toBeGreaterThan(0);
  expect(trial.better!.title).toBe(`Zmienione części: ${better.changed.length}`);
  const next = trial.steps[trial.start + 1]!;
  if (next.build === trial.better!.build) expect(next.detail).toMatch(/starcza już od 12 000 zł/);
  expect((await tried(offer.build, 12_000)).trial.better).toBeNull();
  for (const budget of [Math.ceil(spent), Math.floor(spent) - 100, null]) expect([budget, (await tried(own, budget)).trial.better]).toEqual([budget, null]);
});

test("the trial says only facts of the catalogue, and calls a grade our own", async () => {
  const wanted = needs({ budget: 12_000 });
  const own = cheapestBuild(catalog, {}, wanted, skillOf("gaming").minimums)!.build;
  const { trial, offers } = (await trialOf(catalog, skillOf("gaming"), wanted, {}, { name: "Mój", build: own, reasons: { cpu: "powód", gpu: "powód karty" } }))!;
  const words = trial.builds.flatMap(({ gains, losses }) => [...gains, ...losses]);
  expect(words.length).toBeGreaterThan(5);
  for (const line of words) expect(line).toMatch(/\d|Wi-Fi|cich|cichej|graficzn/);
  for (const line of words.filter((one) => one.includes("klasa"))) expect(line).toContain("nasza ocena");
  for (const one of trial.builds) for (const line of one.lines) if (one.changed.includes(line.part!)) expect(line.reason).toBe("");
  for (const one of trial.builds) if (/do sprawdzenia: [1-9]|Złamane/.test(one.verdict)) expect(one.checks.length).toBeGreaterThan(0);
  expect(offers).toHaveLength(trial.steps.filter(({ offered }) => offered).length + Number(trial.better !== null));
  expect(new Set(trial.builds.map(({ seen }) => seen)).size).toBe(trial.builds.length);
});

test("all budgets are counted in well under a second, and others are served meanwhile", async () => {
  const wanted = needs({ budget: 12_000 });
  const own = cheapestBuild(catalog, {}, wanted, skillOf("gaming").minimums)!.build;
  let longest = 0;
  let last = performance.now();
  const clock = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 1);
  const started = performance.now();
  await budgetsOf(catalog, own, {}, wanted, skillOf("gaming"));
  const all = performance.now() - started;
  clearInterval(clock);
  expect(all).toBeLessThan(1000);
  expect(longest).toBeLessThan(250);
});
