import { cost, fixedBuild } from "./catalog";
import { broken, checkBuild } from "./rules";
import type { Minimums } from "./skills";
import { type Build, type Fixed, type Kind, type Needs, type Part } from "./types";

const ORDER: Kind[] = ["cpu", "motherboard", "ram", "storage", "gpu", "psu", "case", "cooler"];

const LATER = ["complete", "picture", "cooling", "gpu-needed"];

/** The cheapest complete build that meets the needs, whatever the budget. Null when the catalogue has none. */
export function cheapestBuild(catalog: Part[], fixed: Fixed, needs: Needs, minimums: Minimums): { build: Build; price: number } | null {
  const free = { ...needs, budget: null };
  const start = fixedBuild(fixed);
  const spent = cost(catalog, start);
  if (spent === null) return null;
  // A rule that the user's own choices break must not make every build impossible. The screen still shows it.
  const accepted = new Set(broken(checkBuild(catalog, start, free, minimums)).map((r) => r.id).filter((id) => !LATER.includes(id)));
  if (fixed.gpu === null) accepted.add("gpu-needed");
  const fails = (build: Build, done: boolean) => broken(checkBuild(catalog, build, free, minimums)).some((r) => !accepted.has(r.id) && (done || !LATER.includes(r.id)));
  const options = Object.fromEntries(ORDER.map((kind) => [kind, kind in fixed ? [] : catalog
    .filter((p) => p.kind === kind && p.price !== null && !fails({ ...start, [kind]: { id: p.id, owned: false } }, false))
    .sort((a, b) => a.price! - b.price!)])) as Record<Kind, Part[]>;
  const cardNeeded = !!minimums.gpu[needs.resolution ?? "1080p"];
  /** The least that the kinds from this step on can cost. */
  const rest = [...ORDER, null].map((_, step) => ORDER.slice(step).reduce((sum, kind) =>
    sum + (kind in fixed || kind === "cooler" || (kind === "gpu" && !cardNeeded) ? 0 : (options[kind][0]?.price ?? Infinity)), 0));
  let best: { build: Build; price: number } | null = null;
  const visit = (step: number, build: Build, price: number) => {
    if (price + rest[step]! >= (best?.price ?? Infinity)) return;
    if (step === ORDER.length) {
      if (!fails(build, true)) best = { build, price };
      return;
    }
    const kind = ORDER[step]!;
    if (kind in fixed) return visit(step + 1, build, price);
    if (kind === "gpu" || kind === "cooler") visit(step + 1, build, price);
    for (const part of options[kind]) {
      if (price + part.price! + rest[step + 1]! >= (best?.price ?? Infinity)) break;
      const next: Build = { ...build, [kind]: { id: part.id, owned: false } };
      if (!fails(next, false)) visit(step + 1, next, price + part.price!);
    }
  };
  visit(0, start, spent);
  const found = best as { build: Build; price: number } | null;
  return found && { ...found, price: Math.round(found.price * 100) / 100 };
}
