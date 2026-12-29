import { z } from "zod";
import type { Proposal, Shortage } from "../agent/build";
import { cost, isOwned, partOf } from "../catalog";
import { checkBuild, zl } from "../rules";
import type { Skill } from "../skills";
import { type Build, buildSchema, fixedSchema, KIND_NAMES, KINDS, type Needs, needsSchema, type Part, USE_NAMES } from "../types";

/** Everything a chat needs to draw a build, already in words, so that it needs neither the catalogue nor the rules. */
export interface BuildCard {
  name: string;
  total: string;
  budget: string;
  lines: { kind: string; name: string; reason: string; price: string }[];
  ok: boolean;
  verdict: string;
  checks: { title: string; detail: string }[];
}

const proposal = z.object({ name: z.string().max(80), build: buildSchema, reasons: z.record(z.string(), z.string()), summary: z.string(), corrections: z.number() });
/** What the chat keeps and sends back with the next message. This app saves nothing. */
export const chatState = z.object({
  text: z.string().max(4000), needs: needsSchema, fixed: fixedSchema, proposals: z.array(proposal).max(4).optional(),
  shortage: z.object({ build: buildSchema, price: z.number(), missing: z.number() }).optional(), lost: z.array(z.string()).max(4), question: z.string().nullable(),
  /** The build that the person picked in words. */
  chosen: z.string().max(80).optional(),
});
export type ChatState = z.infer<typeof chatState>;
export interface ChatCards extends ChatState {
  summary: string;
  cards: BuildCard[];
}

function cardOf(catalog: Part[], skill: Skill, needs: Needs, { name, build, reasons }: { name: string; build: Build; reasons: Proposal["reasons"] }): BuildCard {
  const total = cost(catalog, build);
  const results = checkBuild(catalog, build, needs, skill.minimums);
  const of = (status: string) => results.filter((r) => r.status === status);
  const [failed, verify] = [of("fail"), of("verify")];
  return {
    name, total: total === null ? "brak ceny" : zl(total),
    budget: total === null || needs.budget === null ? "" : total > needs.budget ? `${zl(total - needs.budget)} ponad budżet` : `zostaje ${zl(needs.budget - total)}`,
    lines: KINDS.flatMap((kind) => {
      const slot = build[kind];
      if (!slot) return [];
      const part = partOf(catalog, kind, slot);
      return [{ kind: KIND_NAMES[kind], name: part?.name ?? "część spoza katalogu", reason: reasons[kind] ?? "", price: isOwned(slot) ? "już masz" : part?.price ? zl(part.price) : "brak ceny" }];
    }),
    ok: !failed.length,
    verdict: failed.length ? `Złamane reguły: ${failed.length}` : verify.length ? `Nic się nie wyklucza, do sprawdzenia: ${verify.length}` : "Części pasują do siebie według sprawdzonych reguł",
    checks: [...failed, ...verify].map(({ title, detail }) => ({ title, detail })),
  };
}

export function withCards(catalog: Part[], skills: Skill[], state: ChatState): ChatCards {
  const { needs } = state;
  const skill = skills.find((s) => s.id === needs.use)!;
  const builds = state.proposals ?? (state.shortage ? [{ name: "Najtańszy pasujący zestaw", build: state.shortage.build as Shortage["build"], reasons: {} }] : []);
  return {
    ...state,
    summary: [USE_NAMES[needs.use], needs.budget !== null && `do ${zl(needs.budget)}`, needs.resolution, needs.quiet && "cichy", needs.small && "mały", needs.wifi && "Wi-Fi"].filter(Boolean).join(" · "),
    cards: builds.map((b) => cardOf(catalog, skill, needs, b)),
  };
}

/** The same cards as plain text, for the model. */
export const inWords = ({ summary, cards, question }: ChatCards, selected?: string): string =>
  [`Needs: ${summary}`, question && `The app asked: ${question}`, ...cards.map((c) => `## ${c.name}${c.name === selected ? " (selected on the screen)" : ""}\nSum: ${c.total}${c.budget ? `, ${c.budget}` : ""}\n${c.lines.map((l) => `- ${l.kind}: ${l.name}, ${l.price}. ${l.reason}`).join("\n")}\nCheck: ${c.verdict}. ${c.checks.map((x) => `${x.title}: ${x.detail}`).join(" ")}`)].filter(Boolean).join("\n");
