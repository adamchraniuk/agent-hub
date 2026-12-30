import { say } from "language";
import type { MyPrice } from "./storage";
import { cost } from "@/lib/catalog";
import { checkBuild, type Result, zl } from "@/lib/rules";
import type { Minimums } from "@/lib/skills";
import type { Build, Kind, Needs, Part } from "@/lib/types";

export interface Shown {
  name: string;
  build: Build;
  /** The build as the agent returned it. */
  base: Build;
  /** Kinds that the user decided. The agent leaves them alone. */
  pins: Kind[];
  reasons: Partial<Record<Kind, string>>;
  summary: string;
  corrections: number;
}

/** What the rules and the prices are counted from. */
export interface Basis {
  catalog: Part[];
  sample?: boolean;
  mine: Record<string, MyPrice>;
  needs: Needs;
  minimums: Minimums;
}

export function stateOf({ catalog, needs, minimums }: Basis, build: Build) {
  const results = checkBuild(catalog, build, needs, minimums);
  const by = (status: Result["status"]) => results.filter((r) => r.status === status);
  const [failed, verify, passed] = [by("fail"), by("verify"), by("pass")];
  const total = cost(catalog, build);
  const over = total !== null && needs.budget !== null && total > needs.budget;
  return {
    failed, verify, passed, over, total,
    sum: total === null ? say("brak ceny", "no price") : zl(total),
    left: total === null || needs.budget === null ? "" : over ? say(`${zl(total - needs.budget)} ponad budżet`, `${zl(total - needs.budget)} over the budget`) : say(`zostaje ${zl(needs.budget - total)}`, `${zl(needs.budget - total)} left`),
    tone: failed.length ? "bad" : verify.length ? "warn" : "ok",
    short: failed.length ? say(`Złamane reguły: ${failed.length}`, `Broken rules: ${failed.length}`) : verify.length ? say(`Do sprawdzenia: ${verify.length}`, `To check: ${verify.length}`) : say("Pasuje", "Fits"),
  };
}

export const same = (a: Build[Kind], b: Build[Kind]) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export interface Option {
  /** Empty for a build without this part. */
  id: string;
  name: string;
  price: number | null;
  /** The change of the sum. Null when one of the two prices is not known. */
  difference: number | null;
  fit: "ok" | "warn" | "bad";
  why: string;
}

const FITS = { ok: 0, warn: 1, bad: 2 };

/** Everything that may stand in the place of a part, with what it would do to the build. */
export function optionsOf(basis: Basis, build: Build, kind: Kind): Option[] {
  const { catalog, needs, minimums } = basis;
  const { [kind]: slot, ...rest } = build;
  const id = slot && "id" in slot ? slot.id : "";
  const now = id ? catalog.find((p) => p.kind === kind && p.id === id)?.price ?? null : 0;
  const before = new Set(stateOf(basis, build).failed.map((r) => r.id));
  const look = (option: Pick<Option, "id" | "name" | "price">): Option => {
    const results = checkBuild(catalog, option.id ? { ...rest, [kind]: { id: option.id, owned: false } } : rest, needs, minimums);
    const broken = results.filter((r) => r.status === "fail" && (r.kinds.includes(kind) || !before.has(r.id)));
    // "To check" is about the parts. An unknown sum or budget says nothing about whether this one fits.
    const unsure = results.filter((r) => r.status === "verify" && r.id !== "budget" && r.kinds.includes(kind));
    const [first] = broken.length ? broken : unsure;
    const titles = (broken.length ? broken : unsure).map((r) => r.title).join(", ");
    return {
      ...option, difference: option.price === null || now === null ? null : Math.round((option.price - now) * 100) / 100, fit: broken.length ? "bad" : unsure.length ? "warn" : "ok",
      why: !first ? say("Pasuje do zestawu", "Fits the build") : `${broken.length ? say("Złamie regułę", "Breaks a rule") : say("Do sprawdzenia", "To check")}: ${titles}. ${first.detail}`,
    };
  };
  const none = kind === "gpu" ? say("Bez osobnej karty", "No separate card") : kind === "cooler" ? say("Chłodzenie z zestawu procesora", "The cooler that comes with the processor") : null;
  return [...(none && slot ? [{ id: "", name: none, price: 0 }] : []), ...catalog.filter((p) => p.kind === kind && p.id !== id)]
    .map(({ id, name, price }) => look({ id, name, price }))
    .sort((a, b) => FITS[a.fit] - FITS[b.fit] || (a.price ?? Infinity) - (b.price ?? Infinity));
}
