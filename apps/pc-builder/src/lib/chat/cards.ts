import { say } from "language";
import type { PcLine } from "pc-drawing";
import { z } from "zod";
import { MAX_REASON, MAX_SUMMARY, type Proposal, type Shortage } from "../agent/build";
import { buildName } from "../buildNames";
import { cost, isOwned, partOf } from "../catalog";
import { checkBuild, zl } from "../rules";
import type { Skill } from "../skills";
import { type Build, buildSchema, fixedSchema, type Kind, kindName, KINDS, type Needs, needsSchema, type Part, useName } from "../types";

/** Everything a chat needs to draw a build, already in words, so that it needs neither the catalogue nor the rules. */
export interface BuildCard {
  name: string;
  total: string;
  budget: string;
  lines: PcLine[];
  ok: boolean;
  verdict: string;
  checks: { title: string; detail: string }[];
}

const proposal = z.object({ name: z.string().max(80), build: buildSchema, reasons: z.partialRecord(z.enum(KINDS), z.string().max(MAX_REASON)), summary: z.string().max(MAX_SUMMARY), corrections: z.number() });
/** A question of the model, and the names of the parts that were left out. */
const MAX_QUESTION = 4000;
/** What the chat keeps and sends back with the next message. This app saves nothing. */
export const chatState = z.object({
  text: z.string().max(4000), needs: needsSchema, fixed: fixedSchema, proposals: z.array(proposal).max(4).optional(),
  shortage: z.object({ build: buildSchema, price: z.number(), missing: z.number() }).optional(), lost: z.array(z.string().max(80)).max(4), question: z.string().max(MAX_QUESTION).nullable(),
  /** The build that the person picked in words. */
  chosen: z.string().max(80).optional(),
});
export type ChatState = z.infer<typeof chatState>;
export interface ChatCards extends ChatState {
  summary: string;
  cards: BuildCard[];
}

/** What a drawing needs to know of a part. */
function factsOf(kind: Kind, part: Part | undefined, build: Build): Pick<PcLine, "part" | "size" | "shape"> {
  const facts = (size: number | null, shape: string | null = null) => ({ part: kind, size, shape });
  switch (part?.kind) {
    case "cpu": return facts(null, !build.cooler && part.coolerIncluded ? "boxed" : null);
    case "gpu": return facts(part.length);
    case "cooler": return facts(part.height);
    case "ram": return facts(part.modules);
    case "storage": return facts(null, part.slot);
    case "motherboard": case "psu": return facts(null, part.format);
    case "case": return facts(null, part.small ? "small" : null);
    default: return facts(null);
  }
}

export function cardOf(catalog: Part[], skill: Skill, needs: Needs, { name, build, reasons }: { name: string; build: Build; reasons: Proposal["reasons"] }): BuildCard {
  const total = cost(catalog, build);
  const results = checkBuild(catalog, build, needs, skill.minimums);
  const of = (status: string) => results.filter((r) => r.status === status);
  const [failed, verify] = [of("fail"), of("verify")];
  return {
    name: buildName(name), total: total === null ? say("brak ceny", "no price") : zl(total),
    budget: total === null || needs.budget === null ? "" : total > needs.budget ? say(`${zl(total - needs.budget)} ponad budżet`, `${zl(total - needs.budget)} over the budget`) : say(`zostaje ${zl(needs.budget - total)}`, `${zl(needs.budget - total)} left`),
    lines: KINDS.flatMap((kind) => {
      const slot = build[kind];
      if (!slot) return [];
      const part = partOf(catalog, kind, slot);
      return [{ kind: kindName(kind), name: part?.name ?? say("część spoza katalogu", "a part outside the catalogue"), reason: reasons[kind] ?? "", price: isOwned(slot) ? say("już masz", "you have it") : part?.price ? zl(part.price) : say("brak ceny", "no price"), ...factsOf(kind, part, build) }];
    }),
    ok: !failed.length,
    verdict: failed.length ? say(`Złamane reguły: ${failed.length}`, `Broken rules: ${failed.length}`) : verify.length ? say(`Nic się nie wyklucza, do sprawdzenia: ${verify.length}`, `Nothing clashes, to check: ${verify.length}`) : say("Części pasują do siebie według sprawdzonych reguł", "The parts fit together by the rules that were checked"),
    checks: [...failed, ...verify].map(({ title, detail }) => ({ title, detail })),
  };
}

export function withCards(catalog: Part[], skills: Skill[], state: ChatState): ChatCards {
  const { needs } = state;
  const skill = skills.find((s) => s.id === needs.use)!;
  const builds = state.proposals ?? (state.shortage ? [{ name: "Najtańszy pasujący zestaw", build: state.shortage.build as Shortage["build"], reasons: {} }] : []);
  return {
    ...state,
    ...(state.chosen !== undefined && { chosen: buildName(state.chosen) }),
    summary: [useName(needs.use), needs.budget !== null && say(`do ${zl(needs.budget)}`, `up to ${zl(needs.budget)}`), needs.resolution, needs.quiet && say("cichy", "quiet"), needs.small && say("mały", "small"), needs.wifi && "Wi-Fi"].filter(Boolean).join(" · "),
    cards: builds.map((b) => cardOf(catalog, skill, needs, b)),
  };
}

/** The same cards as plain text, for the model. */
export const inWords = ({ summary, cards, question }: ChatCards, selected?: string): string =>
  [`Needs: ${summary}`, question && `The app asked: ${question}`, ...cards.map((c) => `## ${c.name}${c.name === selected ? " (selected on the screen)" : ""}\nSum: ${c.total}${c.budget ? `, ${c.budget}` : ""}\n${c.lines.map((l) => `- ${l.kind}: ${l.name}, ${l.price}. ${l.reason}`).join("\n")}\nCheck: ${c.verdict}. ${c.checks.map((x) => `${x.title}: ${x.detail}`).join(" ")}`)].filter(Boolean).join("\n");
