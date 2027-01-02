import { say } from "language";
import { area } from "../geo/polygon";
import { named } from "../names";
import type { LayoutElement, ParcelCard } from "../types";
import { type CheckResult, type RuleResult, shapeOf } from "./check";
import { toBoundary, tooClose } from "./garden";
import { type Broken, brokenIn } from "./place";

/** One sentence about one broken rule, with the names that the person sees on the plan. */
export function sentenceOf(card: ParcelCard, elements: LayoutElement[], { rule, elements: about }: Broken): string {
  const [e, other] = about.map((id) => elements.find((x) => x.id === id));
  if (!e) return rule.detail ? `${named(rule.title)}: ${rule.detail}` : named(rule.title);
  switch (rule.id) {
    case "inside": return say(`${e.label} wychodzi poza działkę`, `${e.label} goes over the edge of the plot`);
    case "existing": return say(`${e.label} wchodzi na budynek`, `${e.label} stands on the building`);
    case "overlap": return other ? say(`${e.label} i ${other.label} nachodzą na siebie`, `${e.label} and ${other.label} overlap`) : named(rule.title);
    case "fire": return other ? say(`${other.label} i ${e.label} stoją za blisko siebie`, `${other.label} and ${e.label} stand too close to each other`) : tooClose(toBoundary(card, e), e) ? say(`${e.label} stoi za blisko granicy`, `${e.label} stands too close to the boundary`) : say(`${e.label} stoi za blisko budynku`, `${e.label} stands too close to a building`);
    case "access": return say(`${e.label}: auto tu nie dojedzie`, `${e.label}: a car cannot get here`);
    default: return `${e.label}: ${named(rule.title)}`;
  }
}

const FIRST = ["fire", "inside", "existing", "overlap", "gazebo-full", "access"];

/** What to say first about a garden, and which element to move. Null when no rule is broken. */
export function headline(card: ParcelCard, check: CheckResult, elements: LayoutElement[]): { text: string; rule: RuleResult; move: string | null } | null {
  const rank = (b: Broken) => (FIRST.indexOf(b.rule.id) + FIRST.length + 1) % (FIRST.length + 1);
  const [first] = brokenIn(check).toSorted((a, b) => rank(a) - rank(b));
  if (!first) return null;
  const movable = elements.filter((e) => first.elements.includes(e.id) && !e.existing).toSorted((a, b) => area([shapeOf(a)]) - area([shapeOf(b)]));
  return { text: sentenceOf(card, elements, first), rule: first.rule, move: FIRST.includes(first.rule.id) ? movable[0]?.id ?? null : null };
}
