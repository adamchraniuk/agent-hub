import { expect, test } from "bun:test";
import { z } from "zod";
import { squareCard, zoning } from "@/testing/cards";
import { loadSkills } from "../skills";
import { budget, evalLayout, LimitReached, type Outcome, runJobs, summary } from "./eval";
import { type ModelCall, ModelFailure } from "./model";

const price = { inputPerMillion: 1, outputPerMillion: 10 };
const request = { system: "", prompt: "", schema: z.any() };
const paid = (async () => ({ value: {}, usage: { input: 1e6, output: 1e5 } })) as unknown as ModelCall;
const outcome = (over: Partial<Outcome> = {}): Outcome => ({ parcel: "p", task: "t", expected: "layout", ok: true, corrections: 0, detail: "", ...over });

test("the limit stops new calls and failed answers count as cost", async () => {
  const { state, guard } = budget(3);
  await guard(paid, price)(request);
  expect(state.spent).toBeCloseTo(2);
  const broken: ModelCall = async () => { throw new ModelFailure("x", { input: 1e6, output: 0 }); };
  await expect(guard(broken, price)(request)).rejects.toBeInstanceOf(ModelFailure);
  expect(state.spent).toBeCloseTo(3);
  await expect(guard(paid, price)(request)).rejects.toBeInstanceOf(LimitReached);
});

test("jobs that finished stay in the report after the limit", async () => {
  const stop = async () => { throw new LimitReached("x"); };
  expect(await runJobs([async () => outcome(), stop, async () => outcome()], 1)).toMatchObject({ skipped: 2, outcomes: [{ ok: true }] });
});

test("a refusal is right only where it is expected", async () => {
  const skill = (await loadSkills()).find((s) => s.id === "small-service")!;
  const base = { card: squareCard(), zoning: zoning(), skill };
  expect(await evalLayout(paid, { ...base, refuse: true }, 0)).toMatchObject({ ok: true, expected: "refusal" });
  expect(await evalLayout(paid, { ...base, refuse: false }, 0)).toMatchObject({ ok: false, expected: "layout" });
});

test("summary counts first tries apart from corrected layouts", () => {
  expect(summary([outcome(), outcome({ corrections: 2 }), outcome({ ok: false, corrections: 3 }), outcome({ expected: "refusal", corrections: null })]))
    .toEqual({ layouts: "2/3", firstTry: "1/3", corrections: "1.7", refusals: "1/1", extraction: "none" });
});
