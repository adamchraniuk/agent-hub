import { describe, expect, test } from "bun:test";
import { minimums, needs, PARTS, worth } from "@/testing/parts";
import type { Skill } from "../skills";
import type { Fixed } from "../types";
import { candidates, MAX_CORRECTIONS, NothingFits, proposeBuild, shortage, VARIANTS, withoutClaims } from "./build";
import { type ModelCall, ModelFailure, ProviderFailure } from "./model";
import { readNeeds } from "./needs";

const skill: Skill = { id: "gaming", title: "Gry", guidance: "guidance", minimums, worth };
const good = { cpu: "cpu", motherboard: "board", ram: "ram", gpu: "gpu", storage: "disk", psu: "psu", case: "case", cooler: "cooler" };

function model(...answers: (Record<string, string | null> | Error)[]) {
  const prompts: string[] = [];
  const call: ModelCall = async ({ prompt, schema }) => {
    const answer = answers[Math.min(prompts.length, answers.length - 1)]!;
    prompts.push(prompt);
    if (answer instanceof Error) throw answer;
    const parsed = schema.safeParse({ parts: answer, reasons: Object.fromEntries(Object.keys(answer).map((k) => [k, "powód"])), summary: "opis" });
    if (!parsed.success) throw new ModelFailure("format");
    return parsed.data;
  };
  return { call, prompts };
}
const input = (fixed: Fixed = {}, over = {}) => ({ catalog: PARTS, needs: needs(over), fixed, skill, variant: VARIANTS[0] });

test("a good choice needs no correction", async () => {
  const { call, prompts } = model(good);
  const run = await proposeBuild(call, input());
  expect(run).toMatchObject({ corrections: 0, build: { gpu: { id: "gpu", owned: false } }, reasons: { cpu: "powód" } });
  expect(prompts).toHaveLength(1);
});

test("a broken rule goes back with its numbers, and the best attempt wins", async () => {
  const { call, prompts } = model({ ...good, psu: "psu-8", case: "case", gpu: "gpu", cpu: "cpu-cheap", cooler: "cooler-low", motherboard: "board-small", storage: "disk-sata" }, good);
  const run = await proposeBuild(call, input());
  expect(run.corrections).toBe(1);
  expect(prompts[1]).toContain("Złącze dysku");
  const stuck = model({ ...good, motherboard: "board-small", storage: "disk-sata" });
  expect((await proposeBuild(stuck.call, input())).build.storage).toEqual({ id: "disk-sata", owned: false });
  expect(stuck.prompts).toHaveLength(1 + MAX_CORRECTIONS);
});

test("the model cannot name a part that is not offered", async () => {
  await expect(proposeBuild(model({ ...good, gpu: "rtx-9999" }).call, input())).rejects.toBeInstanceOf(ModelFailure);
});

test("a provider failure after a usable attempt keeps that attempt", async () => {
  const bad = { ...good, motherboard: "board-small", storage: "disk-sata" };
  expect((await proposeBuild(model(bad, new ProviderFailure("x")).call, input())).corrections).toBe(0);
  await expect(proposeBuild(model(new ProviderFailure("x")).call, input())).rejects.toBeInstanceOf(ProviderFailure);
});

describe("what the user fixed", () => {
  test("is not offered to the model and stays, also when it is removed", async () => {
    const { gpu: _, cooler: __, ...rest } = good;
    const { call, prompts } = model({ ...rest, cpu: "cpu-cheap" });
    const run = await proposeBuild(call, input({ gpu: { id: "gpu", owned: true }, cooler: null }));
    expect(run.build).toMatchObject({ gpu: { id: "gpu", owned: true } });
    expect(run.build.cooler).toBeUndefined();
    expect(prompts[0]).not.toContain("## gpu");
    expect(prompts[0]).toContain("the user has it, costs nothing");
  });
  test("rules out parts that clash with it", () => {
    const ids = candidates(PARTS, { motherboard: { id: "board", owned: false } }, needs(), skill).map((p) => p.id);
    expect(ids).toContain("cpu");
    for (const id of ["cpu-other", "ram-old", "case-small", "board"]) expect(ids).not.toContain(id);
  });
});

describe("the budget is judged before the model is asked", () => {
  test("too small", () => expect(shortage(PARTS, {}, needs({ budget: 4000 }), skill)).toMatchObject({ price: 5000, missing: 1000 }));
  test("enough", () => expect(shortage(PARTS, {}, needs(), skill)).toBeNull());
  test("nothing in the catalogue", () => expect(() => shortage(PARTS, {}, needs({ ramGb: 256 }), skill)).toThrow(NothingFits));
  test("fixed parts that clash go to the user, not to an error", () =>
    expect(shortage(PARTS, { cpu: { id: "cpu-other", owned: false }, motherboard: { id: "board", owned: false } }, needs(), skill)).toBeNull());
});

test("sentences that claim a fit or a price are cut, the rest stays", () => {
  expect(withoutClaims("Cichy i trwały. Zmieści się w obudowie. Razem 8951 zł.")).toBe("Cichy i trwały.");
  expect(withoutClaims("Mniej pamięci, żeby zmieścić się w budżecie.")).toBe("Mniej pamięci, żeby zmieścić się w budżecie.");
  expect(withoutClaims("Dysk 2.5 cala na gry.")).toBe("Dysk 2.5 cala na gry.");
});

test("a chosen part without a price does not mean that nothing fits", () => {
  const catalog = PARTS.map((p) => (p.id === "cooler" ? { ...p, price: null } : p));
  expect(shortage(catalog, { cooler: { id: "cooler", owned: false } }, needs(), skill)).toBeNull();
});

test("a second owned part of one kind is named, not dropped in silence", async () => {
  const call: ModelCall = async ({ schema }) => schema.parse({
    use: "gaming", budget: 9000, resolution: null, quiet: false, small: false, wifi: false, ramGb: null, storageGb: null, wishes: "", question: null,
    owned: [{ kind: "storage", name: "Samsung 980" }, { kind: "storage", name: "WD Blue" }],
  });
  const read = await readNeeds(call, PARTS, "x");
  expect(read.owned.storage).toEqual({ unlisted: "Samsung 980" });
  expect(read.question).toContain("WD Blue");
});

test("the model is not asked when a needed kind has no part, also after the user removed another one", async () => {
  const { call, prompts } = model(good);
  await expect(proposeBuild(call, input({ cooler: null }, { ramGb: 256 }))).rejects.toBeInstanceOf(NothingFits);
  expect(prompts).toEqual([]);
});
