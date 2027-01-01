import { cost, isOwned, partOf } from "./catalog";
import { broken, checkBuild } from "./rules";
import type { Skill } from "./skills";
import { BUDGET, type Build, type Fixed, type Kind, type Needs, type Part, type Slot } from "./types";

/** What decides how good a computer is for its use. The other parts only have to fit. */
const VALUED = ["cpu", "gpu", "ram", "storage"] as const;
const FITTING = ["motherboard", "psu", "case", "cooler"] as const;
type Valued = (typeof VALUED)[number];
type Fitting = (typeof FITTING)[number];
type Values = Record<Valued, number>;

const STEPS = [250, 500, 1000, 2000, 5000];
const MAX_STEPS = 60;
/** How many steps beyond the last change, so that the person sees that nothing more comes. */
const BEYOND = 2;
/** For Wi-Fi, a fast disk or a part of a quiet series that a cheaper build loses. */
const LOST_POINTS = 2;
const TURN_MS = 15;
/** Rules about a part that is not there yet, so they prove nothing about two parts. */
const LATER = ["complete", "picture", "cooling", "gpu-needed"];

export interface BudgetStep {
  budget: number;
  /** The same object in every step that has the same build. Null when no build without a new broken rule fits this budget. */
  build: Build | null;
}
export interface Budgets {
  steps: BudgetStep[];
  /** The place of the person's own build. */
  start: number;
  /** A better build for the budget of now, when the person's own one leaves money for it. No step above is worse than it. */
  better: Build | null;
  /** From this step on more money changes nothing. */
  enough: number;
}

interface Option {
  kind: Kind;
  slot?: Slot;
  part?: Part;
  price: number;
  changed: number;
  lost: number;
}
interface Rest {
  price: number;
  changed: number;
  lost: number;
  options: Option[];
}
interface Candidate extends Rest {
  values: Values;
  worth: number;
}

const gradeOf = (part: Part | undefined, needs: Needs) => (part && "grades" in part ? (part.grades?.[needs.use] ?? null) : null);
/** Null when it is not known. A missing card is the lowest one. */
function valueOf(kind: Valued, part: Part | undefined, needs: Needs): number | null {
  if (!part) return 0;
  return part.kind === "ram" || part.kind === "storage" ? part.capacity : gradeOf(part, needs);
}
const comfortOf = (part: Part | undefined) => !!part && (("quiet" in part && part.quiet === true) || ("wifi" in part && part.wifi === true) || ("slot" in part && part.slot === "M.2"));
const loses = (before: Part | undefined, after: Part | undefined) => Number(comfortOf(before) && !comfortOf(after));
/** Lets the server answer others while this one is being counted. */
function breather() {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < TURN_MS) return;
    await new Promise((done) => setTimeout(done));
    since = performance.now();
  };
}

/** The cheapest way for each number of changed parts and of lost comforts. */
function keep(into: Map<number, Rest>, rest: Rest) {
  const key = rest.changed * 10 + rest.lost;
  const known = into.get(key);
  if (!known || rest.price < known.price) into.set(key, rest);
}

/**
 * The same computer for other budgets. It starts from the person's own build and goes up and down from it, so that
 * more money never gives less of anything that counts for the use. Null when a part has no price.
 */
export async function budgetsOf(catalog: Part[], own: Build, fixed: Fixed, needs: Needs, skill: Pick<Skill, "minimums" | "worth">): Promise<Budgets | null> {
  const breathe = breather();
  const spent = cost(catalog, own);
  if (spent === null) return null;
  const { enough, points, cpuUpToCard } = skill.worth;
  const free = { ...needs, budget: null };
  const known = new Map(catalog.toReversed().map((p) => [`${p.kind} ${p.id}`, p]));
  const partsIn = (build: Build) => Object.entries(build).flatMap(([kind, slot]) => (slot && "id" in slot ? (known.get(`${kind} ${slot.id}`) ?? []) : []));
  const brokenIn = (build: Build) => broken(checkBuild(partsIn(build), build, free, skill.minimums)).map((r) => r.id);
  const accepted = new Set(brokenIn(own));
  const buildOf = (options: Option[]): Build => Object.fromEntries(options.flatMap(({ kind, slot }) => (slot ? [[kind, slot]] : [])));
  const clash = (options: Option[], later = false) => brokenIn(buildOf(options)).some((id) => !accepted.has(id) && (later || !LATER.includes(id)));

  const pairs = new Map<string, boolean>();
  const nameOf = ({ slot }: Option) => (!slot ? "" : "id" in slot ? slot.id : "unlisted");
  const fit = (...options: Option[]) => {
    const key = options.map((o) => `${o.kind} ${nameOf(o)}`).join("|");
    let fits = pairs.get(key);
    if (fits === undefined) pairs.set(key, (fits = !clash(options)));
    return fits;
  };

  const mine = (kind: Kind): Option => {
    const part = partOf(catalog, kind, own[kind]);
    return { kind, slot: own[kind], part, price: own[kind] && !isOwned(own[kind]) ? part!.price! : 0, changed: 0, lost: 0 };
  };
  const ownValues = Object.fromEntries(VALUED.map((kind) => [kind, valueOf(kind, mine(kind).part, needs)])) as Record<Valued, number | null>;
  const optionsOf = (kind: Kind): Option[] => {
    const now = mine(kind);
    const unknown = (VALUED as readonly Kind[]).includes(kind) && ownValues[kind as Valued] === null;
    if (kind in fixed || isOwned(now.slot) || unknown) return [now];
    const others = catalog.filter((p) => p.kind === kind && p.price !== null && p.id !== (now.part?.id ?? "")).map((part): Option => ({ kind, slot: { id: part.id, owned: false }, part, price: part.price!, changed: 1, lost: loses(now.part, part) }));
    const without: Option[] = (kind === "gpu" || kind === "cooler") && now.slot ? [{ kind, price: 0, changed: 1, lost: loses(now.part, undefined) }] : [];
    return [now, ...without, ...others].filter((option) => fit(option));
  };
  const options = Object.fromEntries([...VALUED, ...FITTING].map((kind) => [kind, optionsOf(kind)])) as Record<Kind, Option[]>;

  const caps: Values = { cpu: enough.cpu, gpu: enough.gpu[needs.resolution ?? "1080p"] ?? 0, ram: Math.max(enough.ramGb, needs.ramGb ?? 0), storage: Math.max(enough.storageGb, needs.storageGb ?? 0) };
  const worthOf = (values: Values) => {
    const cpu = Math.min(values.cpu, caps.cpu, cpuUpToCard && values.gpu ? values.gpu : Infinity);
    const doubled = (kind: "ram" | "storage") => points[kind] * Math.log2(1 + Math.min(values[kind], caps[kind]));
    return points.cpu * cpu + points.gpu * Math.min(values.gpu, caps.gpu) + doubled("ram") + doubled("storage");
  };

  /** Every way to complete a processor and a card, with the boards that take the memory and the disk. */
  const completions = (cpu: Option, gpu: Option, boards: Option[]): Rest[] => {
    const found = new Map<number, Rest>();
    const psus = options.psu.filter((psu) => fit(cpu, gpu, psu));
    const needsCooler = brokenIn(buildOf([cpu])).includes("cooling") && !accepted.has("cooling");
    const coolers = options.cooler.filter((cooler) => (cooler.slot ? fit(cpu, cooler) : !needsCooler));
    for (const board of boards) for (const box of options.case) {
      if (!fit(board, box) || !fit(gpu, box)) continue;
      const best = (from: Option[], fits: (option: Option) => boolean) => {
        const cheapest = new Map<number, Option>();
        for (const option of from) {
          const key = option.changed * 10 + option.lost;
          if (option.price < (cheapest.get(key)?.price ?? Infinity) && fits(option)) cheapest.set(key, option);
        }
        return [...cheapest.values()];
      };
      const power = best(psus, (psu) => fit(board, psu) && fit(psu, box));
      const cooling = best(coolers, (cooler) => fit(cooler, box));
      for (const psu of power) for (const cooler of cooling) {
        const all = [board, psu, box, cooler];
        keep(found, { price: all.reduce((sum, o) => sum + o.price, 0), changed: all.reduce((sum, o) => sum + o.changed, 0), lost: all.reduce((sum, o) => sum + o.lost, 0), options: all });
      }
    }
    return [...found.values()];
  };

  const candidates: Candidate[] = [];
  /** A part of the person that we know nothing of stays in every build, so it makes no difference. */
  const values = (kind: Valued, option: Option) => (ownValues[kind] === null ? 0 : valueOf(kind, option.part, needs));
  const memo = new Map<string, Rest[]>();
  for (const cpu of options.cpu) for (const gpu of options.gpu) {
    await breathe();
    const lacks = gpu.slot ? [] : brokenIn(buildOf([cpu])).filter((id) => (id === "picture" || id === "gpu-needed") && !accepted.has(id));
    if (lacks.length) continue;
    for (const ram of options.ram) {
      if (!fit(cpu, ram)) continue;
      for (const storage of options.storage) {
        const all = { cpu: values("cpu", cpu), gpu: values("gpu", gpu), ram: values("ram", ram), storage: values("storage", storage) };
        if (Object.values(all).includes(null)) continue;
        const boards = options.motherboard.filter((board) => fit(cpu, board) && fit(board, ram) && fit(board, storage));
        const key = [nameOf(cpu), nameOf(gpu), ...boards.map(nameOf)].join("|");
        let rests = memo.get(key);
        if (!rests) memo.set(key, (rests = completions(cpu, gpu, boards)));
        const four = [cpu, gpu, ram, storage];
        const [price, changed, lost] = [four.reduce((sum, o) => sum + o.price, 0), four.reduce((sum, o) => sum + o.changed, 0), four.reduce((sum, o) => sum + o.lost, 0)];
        const worth = worthOf(all as Values);
        for (const rest of rests) candidates.push({ values: all as Values, worth, price: price + rest.price, changed: changed + rest.changed, lost: lost + rest.lost, options: [...four, ...rest.options] });
      }
    }
  }

  const refused = new Set<Candidate>();
  /** The most for the use, then the fewest changed parts, then the lowest price. */
  const bestOf = (from: Candidate[], budget: number, points: (one: Candidate) => number): Candidate | null => {
    for (;;) {
      let best: Candidate | null = null;
      for (const one of from) {
        if (one.price > budget || refused.has(one)) continue;
        const ahead = best ? points(one) - points(best) || best.changed - one.changed || best.price - one.price : 1;
        if (ahead > 0) best = one;
      }
      // Two parts that fit each other may still break a rule about three.
      if (!best || !clash(best.options, true)) return best;
      refused.add(best);
    }
  };
  const every = (test: (kind: Valued) => boolean) => VALUED.every(test);
  const start: Candidate = { values: Object.fromEntries(VALUED.map((kind) => [kind, ownValues[kind] ?? 0])) as Values, worth: 0, price: spent, changed: 0, lost: 0, options: [...VALUED, ...FITTING].map(mine) };
  start.worth = worthOf(start.values);
  const better = candidates.filter((one) => !one.lost && one.worth > start.worth && one.options.slice(0, VALUED.length).every((option, at) => {
    const kind = VALUED[at]!;
    return !option.changed || (one.values[kind] >= start.values[kind] && one.values[kind] <= caps[kind]);
  }));
  const cheaper = candidates.filter((one) => one.price < spent && every((kind) => one.values[kind] <= start.values[kind]));

  const cheapest = bestOf(cheaper, Infinity, (one) => -one.price)?.price ?? spent;
  const top = bestOf(better, Infinity, (one) => one.worth)?.price ?? spent;
  const middle = Math.max(needs.budget ?? 0, spent);
  const size = STEPS.find((step) => (Math.max(top, middle) - cheapest) / step <= MAX_STEPS - 2 * BEYOND) ?? STEPS.at(-1)!;
  const base = needs.budget !== null && needs.budget >= spent ? needs.budget : Math.ceil(spent / size) * size;
  const from = Math.max(BUDGET.min, (Math.ceil(cheapest / size) - BEYOND) * size);
  const to = Math.min(BUDGET.max, (Math.ceil(Math.max(top, base) / size) + BEYOND) * size);
  const amounts = [...new Set([base, ...Array.from({ length: Math.floor((to - from) / size) + 1 }, (_, at) => from + at * size)])].sort((a, b) => a - b);
  const at = amounts.indexOf(base);

  const found: (Candidate | null)[] = [];
  found[at] = start;
  for (let i = at - 1, before: Candidate | null = start; i >= 0; i--) {
    await breathe();
    const above: Candidate | null = before;
    if (above && above.price > amounts[i]!) before = bestOf(cheaper.filter((one) => every((kind) => one.values[kind] <= above.values[kind])), amounts[i]!, (one) => one.worth - LOST_POINTS * one.lost);
    found[i] = before;
  }
  const above = (before: Candidate, budget: number) => bestOf(better.filter((one) => one.worth > before.worth && every((kind) => one.values[kind] >= before.values[kind])), budget, (one) => one.worth);
  const now = base === needs.budget ? above(start, base) : null;
  for (let i = at + 1, before = now ?? start; i < amounts.length; i++) {
    await breathe();
    before = above(before, amounts[i]!) ?? before;
    found[i] = before;
  }
  const builds = new Map<Candidate, Build>([[start, own]]);
  for (const one of [now, ...found]) if (one && !builds.has(one)) builds.set(one, buildOf(one.options));
  return {
    steps: amounts.map((budget, i) => ({ budget, build: found[i] ? builds.get(found[i])! : null })),
    start: at,
    better: now && builds.get(now)!,
    enough: found.findIndex((one) => one === found.at(-1)),
  };
}
