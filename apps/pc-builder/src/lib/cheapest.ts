import { cost, fixedBuild } from "./catalog";
import { broken, checkBuild } from "./rules";
import type { Minimums } from "./skills";
import { type Build, type Fixed, type Kind, type Needs, type Part } from "./types";

const ORDER: Kind[] = ["cpu", "motherboard", "ram", "storage", "gpu", "psu", "case", "cooler"];

type Options = Record<Kind, Part[]>;

const LATER = ["complete", "picture", "cooling", "gpu-needed"];

/** The cheapest complete build that meets the needs, whatever the budget. Null when the catalogue has none. */
export function cheapestBuild(catalog: Part[], fixed: Fixed, needs: Needs, minimums: Minimums): { build: Build; price: number } | null {
  if (ORDER.some((kind) => fixed[kind] === null && kind !== "gpu" && kind !== "cooler")) return null;
  const free = { ...needs, budget: null };
  const start = fixedBuild(fixed);
  const spent = cost(catalog, start);
  if (spent === null) return null;
  // A rule that the user's own choices break must not make every build impossible. The screen still shows it.
  const accepted = new Set(broken(checkBuild(catalog, start, free, minimums)).map((r) => r.id).filter((id) => !LATER.includes(id)));
  if (fixed.gpu === null) accepted.add("gpu-needed");
  const known = new Map(catalog.toReversed().map((p) => [`${p.kind} ${p.id}`, p]));
  /** Only the parts in the build go to the rules, because each check looks its parts up in this list. */
  const partsIn = (build: Build) => Object.entries(build).flatMap(([kind, slot]) => (slot && "id" in slot ? (known.get(`${kind} ${slot.id}`) ?? []) : []));
  const brokenIn = (build: Build) => broken(checkBuild(partsIn(build), build, free, minimums)).map((r) => r.id).filter((id) => !accepted.has(id));
  const fails = (build: Build, done: boolean) => brokenIn(build).some((id) => done || !LATER.includes(id));
  const slot = (part: Part) => ({ id: part.id, owned: false });
  const options = Object.fromEntries(ORDER.map((kind) => [kind, kind in fixed ? [] : catalog
    .filter((p) => p.kind === kind && p.price !== null && !fails({ ...start, [kind]: slot(p) }, false))
    .sort((a, b) => a.price! - b.price!)])) as Options;
  const pairs = new Map<string, boolean>();
  const fit = (a: Part, b: Part) => {
    const key = `${a.kind} ${a.id} ${b.kind} ${b.id}`;
    let fits = pairs.get(key);
    if (fits === undefined) {
      // A card of unknown power turns a failed "power" into "verify", so before the card is chosen that rule proves nothing.
      const open = !("gpu" in fixed) && a.kind !== "gpu" && b.kind !== "gpu";
      fits = !brokenIn({ ...start, [a.kind]: slot(a), [b.kind]: slot(b) }).some((id) => !LATER.includes(id) && !(open && id === "power"));
      pairs.set(key, fits);
    }
    return fits;
  };
  /** The least that the kinds from this step on can cost. A processor may need a card for the picture or a cooler. */
  const least = (step: number, build: Build, left: Options) => {
    const lacks = brokenIn(build);
    const needs = { gpu: lacks.includes("gpu-needed") || lacks.includes("picture"), cooler: lacks.includes("cooling") };
    const open = ORDER.slice(step).filter((kind) => !(kind in fixed));
    if ((needs.gpu && !open.includes("gpu")) || (needs.cooler && !open.includes("cooler"))) return Infinity;
    return open.reduce((sum, kind) => sum + ((kind === "gpu" || kind === "cooler") && !needs[kind] ? 0 : (left[kind][0]?.price ?? Infinity)), 0);
  };
  let best: { build: Build; price: number } | null = null;
  const visit = (step: number, build: Build, price: number, left: Options) => {
    if (price + least(step, build, left) >= (best?.price ?? Infinity)) return;
    if (step === ORDER.length) {
      if (!fails(build, true)) best = { build, price };
      return;
    }
    const kind = ORDER[step]!;
    if (kind in fixed) return visit(step + 1, build, price, left);
    if (kind === "gpu" || kind === "cooler") visit(step + 1, build, price, { ...left, [kind]: [] });
    for (const part of left[kind]) {
      if (price + part.price! >= (best?.price ?? Infinity)) break;
      const next: Build = { ...build, [kind]: slot(part) };
      if (fails(next, false)) continue;
      const later = ORDER.slice(step + 1);
      visit(step + 1, next, price + part.price!, { ...left, ...Object.fromEntries(later.map((other) => [other, left[other].filter((p) => fit(part, p))])) });
    }
  };
  visit(0, start, spent, options);
  const found = best as { build: Build; price: number } | null;
  return found && { ...found, price: Math.round(found.price * 100) / 100 };
}
