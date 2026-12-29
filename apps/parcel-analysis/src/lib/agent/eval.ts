import type { Skill } from "../skills";
import type { ParcelCard, Zoning } from "../types";
import { failures, LayoutRefused, runLayout } from "./layout";
import { type ModelCall, ModelFailure, type Usage } from "./model";
import { type Extraction, extractZoning, ZONING_KEYS } from "./zoning";

export class LimitReached extends Error {}

export interface Price {
  inputPerMillion: number;
  outputPerMillion: number;
}

/** No new call starts above the limit. Calls already running can go over it by their own cost. */
export function budget(limitUsd: number) {
  const state = { spent: 0 };
  const add = (usage: Usage, price: Price) => {
    state.spent += (usage.input * price.inputPerMillion + usage.output * price.outputPerMillion) / 1e6;
  };
  const guard = (call: ModelCall, price: Price): ModelCall => async (request) => {
    if (state.spent >= limitUsd) throw new LimitReached(`Cost limit of $${limitUsd} reached.`);
    try {
      const result = await call(request);
      add(result.usage, price);
      return result;
    } catch (error) {
      if (error instanceof ModelFailure) add(error.usage, price);
      throw error;
    }
  };
  return { state, guard };
}

export interface LayoutCase {
  card: ParcelCard;
  zoning: Zoning;
  skill: Skill;
  /** Set by hand, not by the zone check that is under test. */
  refuse: boolean;
}

export interface Outcome {
  parcel: string;
  task: string;
  expected: "layout" | "refusal" | "values";
  ok: boolean;
  corrections: number | null;
  detail: string;
}

const failed = (error: unknown) => {
  if (error instanceof LimitReached) throw error;
  return error instanceof Error ? error.message.slice(0, 200) : String(error);
};

export async function evalLayout(call: ModelCall, { card, zoning, skill, refuse }: LayoutCase, run: number): Promise<Outcome> {
  const base = { parcel: card.id, task: skill.id, expected: refuse ? ("refusal" as const) : ("layout" as const) };
  try {
    const result = await runLayout(call, { card, zoning, skill, brief: { buildingType: skill.title, minArea: null, wishes: "" }, assumptions: { access: null }, variant: skill.variants[run % skill.variants.length]! });
    const broken = result.check.results.filter((r) => r.status === "fail").map((r) => r.title);
    return { ...base, ok: !refuse && failures(result.check) === 0, corrections: result.corrections, detail: broken.join("; ") };
  } catch (error) {
    if (error instanceof LayoutRefused) return { ...base, ok: refuse, corrections: null, detail: error.message };
    return { ...base, ok: false, corrections: null, detail: failed(error) };
  }
}

export async function evalExtraction(call: ModelCall, zone: string, use: string, pages: string[], expected: Extraction): Promise<Outcome> {
  const base = { parcel: zone, task: "zoning", expected: "values" as const, corrections: null };
  try {
    const { zoning } = await extractZoning(call, pages, zone, use);
    const wrong = ZONING_KEYS.flatMap((key) => {
      const want = expected.values.find((v) => v.key === key)?.value ?? null;
      return zoning.values[key] === want ? [] : [`${key}: ${zoning.values[key]} instead of ${want}`];
    });
    return { ...base, ok: !wrong.length, detail: wrong.join("; ") };
  } catch (error) {
    return { ...base, ok: false, detail: failed(error) };
  }
}

/** Runs jobs a few at a time and keeps what finished when the cost limit stops the rest. */
export async function runJobs(jobs: (() => Promise<Outcome>)[], parallel: number): Promise<{ outcomes: Outcome[]; skipped: number }> {
  const outcomes: Outcome[] = [];
  let next = 0;
  let stopped = false;
  await Promise.all(Array.from({ length: Math.min(parallel, jobs.length) }, async () => {
    while (!stopped && next < jobs.length) {
      try {
        outcomes.push(await jobs[next++]!());
      } catch (error) {
        if (!(error instanceof LimitReached)) throw error;
        stopped = true;
      }
    }
  }));
  return { outcomes, skipped: jobs.length - outcomes.length };
}

export function summary(outcomes: Outcome[]) {
  const share = (list: Outcome[]) => (list.length ? `${list.filter((o) => o.ok).length}/${list.length}` : "none");
  const layouts = outcomes.filter((o) => o.expected === "layout");
  const corrected = layouts.flatMap((o) => (o.corrections === null ? [] : [o.corrections]));
  return {
    layouts: share(layouts),
    firstTry: `${layouts.filter((o) => o.ok && o.corrections === 0).length}/${layouts.length}`,
    refusals: share(outcomes.filter((o) => o.expected === "refusal")),
    extraction: share(outcomes.filter((o) => o.expected === "values")),
    corrections: corrected.length ? (corrected.reduce((a, b) => a + b, 0) / corrected.length).toFixed(1) : "-",
  };
}
