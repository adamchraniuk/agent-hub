import { createHash } from "node:crypto";
import { say } from "language";
import type { Trial, TrialBuild, TrialStep } from "pc-drawing";
import { budgetsOf } from "./budgets";
import { type BuildCard, cardOf } from "./chat/cards";
import { cost, partsOf } from "./catalog";
import { zl } from "./rules";
import type { Skill } from "./skills";
import { type Build, type Fixed, kindName, KINDS, type Needs, type Part, type Parts, useName } from "./types";

const changedIn = (own: Build, build: Build) => KINDS.filter((kind) => JSON.stringify(own[kind] ?? null) !== JSON.stringify(build[kind] ?? null));
/** Says whether the person still has the build and the needs that the trial began from. */
const startOf = (catalog: Part[], build: Build, needs: Needs, fixed: Fixed) => createHash("sha256").update(JSON.stringify([markOf(catalog, build), needs, KINDS.map((kind) => fixed[kind])])).digest("hex").slice(0, 16);
/** Says whether a build is still the one that the person saw, also when only a price has changed. */
const markOf = (catalog: Part[], build: Build) => createHash("sha256").update(JSON.stringify([KINDS.map((kind) => build[kind] ?? null), cost(catalog, build)])).digest("hex").slice(0, 16);
const gb = (value: number) => `${value} GB`;
const disk = (value: number) => (value % 1000 ? gb(value) : `${value / 1000} TB`);

/** Only facts of the catalogue, and our grades, which are called so. */
function differences(before: Parts, after: Parts, needs: Needs): { gains: string[]; losses: string[] } {
  const gains: string[] = [];
  const losses: string[] = [];
  const compare = (was: number | null | undefined, is: number | null | undefined, words: (is: string, was: string) => string, unit: (value: number) => string = String) => {
    if (was == null || is == null || was === is) return;
    (is > was ? gains : losses).push(words(unit(is), unit(was)));
  };
  const use = useName(needs.use);
  const grade = (name: string) => (is: string, was: string) => say(`${name}: klasa ${is} zamiast ${was} (${use}, nasza ocena 1–5)`, `${name}: grade ${is} instead of ${was} (${use}, our own mark 1–5)`);
  if (before.gpu && !after.gpu) losses.push(say("Bez osobnej karty graficznej", "No separate graphics card"));
  if (!before.gpu && after.gpu) gains.push(say("Osobna karta graficzna", "A separate graphics card"));
  compare(before.gpu?.grades?.[needs.use], after.gpu?.grades?.[needs.use], grade(kindName("gpu")));
  compare(before.cpu?.grades?.[needs.use], after.cpu?.grades?.[needs.use], grade(kindName("cpu")));
  compare(before.gpu?.memory, after.gpu?.memory, (is, was) => say(`${is} pamięci karty zamiast ${was}`, `${is} of card memory instead of ${was}`), gb);
  compare(before.cpu?.cores, after.cpu?.cores, (is, was) => say(`Rdzenie procesora: ${is} zamiast ${was}`, `Processor cores: ${is} instead of ${was}`));
  compare(before.ram?.capacity, after.ram?.capacity, (is, was) => say(`${is} pamięci zamiast ${was}`, `${is} of memory instead of ${was}`), gb);
  compare(before.storage?.capacity, after.storage?.capacity, (is, was) => say(`Dysk ${is} zamiast ${was}`, `A disk of ${is} instead of ${was}`), disk);
  const slots = [before.storage?.slot, after.storage?.slot];
  if (slots[0] && slots[1] && slots[0] !== slots[1]) (slots[1] === "M.2" ? gains : losses).push(say(`Dysk ${slots[1]} zamiast ${slots[0]}`, `A disk with ${slots[1]} instead of ${slots[0]}`));
  compare(before.psu?.power, after.psu?.power, (is, was) => say(`Zasilacz ${is} zamiast ${was}`, `A power supply of ${is} instead of ${was}`), (value) => `${value} W`);
  const wifi = [before.motherboard?.wifi, after.motherboard?.wifi];
  if (wifi[0] === false && wifi[1]) gains.push(say("Wi-Fi na płycie głównej", "Wi-Fi on the motherboard"));
  if (wifi[0] && wifi[1] === false) losses.push(say("Płyta główna bez Wi-Fi", "No Wi-Fi on the motherboard"));
  for (const kind of ["gpu", "psu", "cooler"] as const) {
    const quiet = [before[kind]?.quiet, after[kind]?.quiet];
    if (!after[kind] && kind === "gpu") continue;
    const name = kindName(kind);
    if (quiet[0] && !quiet[1]) losses.push(quiet[1] === false ? say(`${name}: nie z cichej serii`, `${name}: not of a quiet series`) : say(`${name}: nie wiemy, czy jest ciche`, `${name}: we do not know whether it is quiet`));
    if (quiet[0] === false && quiet[1]) gains.push(say(`${name}: z cichej serii`, `${name}: of a quiet series`));
  }
  return { gains, losses };
}

export interface Priced {
  budget: number;
  build: Build;
  seen: string;
}
export interface Counted {
  trial: Trial;
  /** What a person may take, by its budget. */
  offers: Priced[];
}

/** Null when the builds cannot be counted, because a part has no price. */
export async function trialOf(catalog: Part[], skill: Skill, needs: Needs, fixed: Fixed, { name, build: own, reasons }: { name: string; build: Build; reasons: Parameters<typeof cardOf>[3]["reasons"] }): Promise<Counted | null> {
  const found = await budgetsOf(catalog, own, fixed, needs, skill);
  if (!found) return null;
  const { steps, start, better, enough } = found;
  const spent = cost(catalog, own)!;
  const before = partsOf(catalog, own);
  const kinds: Build[] = [];
  const builds: TrialBuild[] = [];
  const placeOf = (build: Build) => {
    const known = kinds.indexOf(build);
    if (known >= 0) return known;
    const changed = changedIn(own, build);
    const kept = Object.fromEntries(Object.entries(reasons).filter(([kind]) => !changed.includes(kind as never)));
    const { total, lines, ok, verdict, checks }: BuildCard = cardOf(catalog, skill, { ...needs, budget: cost(catalog, build) }, { name, build, reasons: kept });
    builds.push({ total, lines, ok, verdict, checks, changed, ...differences(before, partsOf(catalog, build), needs), seen: markOf(catalog, build) });
    return kinds.push(build) - 1;
  };
  const titleOf = (build: Build) => {
    const { length } = changedIn(own, build);
    return say(`Zmienione części: ${length}`, `Changed parts: ${length}`);
  };
  const left = (budget: number, price: number) => say(`Zostaje ${zl(budget - price)}.`, `${zl(budget - price)} left.`);
  const lowest = steps.find(({ build }) => build)?.build;
  const told = (budget: number, build: Build | null, at: number): Pick<TrialStep, "title" | "detail"> => {
    // A round amount, and surely enough.
    const enoughFor = lowest ? zl(Math.ceil(cost(catalog, lowest)!)) : "";
    if (!build) return { title: say("Za mało na taki komputer", "Too little for such a computer"), detail: say(`Najtańszy zestaw, który spełnia te same warunki, kosztuje ${enoughFor}.`, `The cheapest build that meets the same conditions costs ${enoughFor}.`) };
    const price = cost(catalog, build)!;
    if (at === start) return { title: say("To zestaw, który masz teraz", "This is the build you have now"), detail: needs.budget !== null && price > needs.budget ? say(`Kosztuje ${zl(price)}, czyli ${zl(price - needs.budget)} ponad Twój budżet.`, `It costs ${zl(price)}, so ${zl(price - needs.budget)} over your budget.`) : left(budget, price) };
    const over = at > start && at >= enough;
    const pocket = say(`Więcej nie jest potrzebne do tego zastosowania, więc ${zl(budget - price)} zostaje w kieszeni.`, `This use needs no more, so ${zl(budget - price)} stays in your pocket.`);
    if (build === own) return { title: say("Zestaw się nie zmienia", "The build does not change"), detail: at < start ? `${say("Nadal starcza na te same części.", "It is still enough for the same parts.")} ${left(budget, spent)}` : over ? pocket : `${say("Nie starcza jeszcze na nic lepszego do tego zastosowania.", "It is not yet enough for anything better for this use.")} ${left(budget, spent)}` };
    const title = titleOf(build);
    const { gains, losses } = builds[placeOf(build)]!;
    const same = gains.length || losses.length ? "" : `${say("Tańsze części, a klasa, pamięć i dysk zostają takie same.", "Cheaper parts, and the grades, the memory and the disk stay the same.")} `;
    const since = build === better ? steps[start]!.budget : steps.find((step) => step.build === build)!.budget;
    const wait = at > start && since < budget ? `${say(`Ten zestaw starcza już od ${zl(since)}.`, `${zl(since)} is already enough for this build.`)} ` : "";
    return { title, detail: `${same}${over ? pocket : `${wait}${left(budget, price)}`}` };
  };
  const budgetNow = steps[start]!.budget;
  const offered = [...(better ? [{ budget: budgetNow, build: better }] : []), ...steps];
  return {
    trial: {
      name, from: startOf(catalog, own, needs, fixed), start, builds,
      better: better && { build: placeOf(better), title: titleOf(better), detail: left(budgetNow, cost(catalog, better)!) },
      steps: steps.map(({ budget, build }, at) => ({ budget, label: zl(budget), build: build && placeOf(build), offered: !!build && build !== own, ...told(budget, build, at) })),
    },
    offers: offered.flatMap(({ budget, build }) => (build && build !== own ? [{ budget, build, seen: builds[placeOf(build)]!.seen }] : [])),
  };
}
