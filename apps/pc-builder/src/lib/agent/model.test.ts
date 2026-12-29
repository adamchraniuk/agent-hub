import { expect, test } from "bun:test";
import { PARTS } from "@/testing/parts";
import { type ModelCall, ModelUnavailable, resolveCall } from "./model";
import { readNeeds } from "./needs";

test("a missing key is explained in Polish", () => {
  expect(() => resolveCall("google:some-model", {})).toThrow(ModelUnavailable);
  expect(() => resolveCall("google:some-model", {})).toThrow("Brakuje GOOGLE_GENERATIVE_AI_API_KEY");
});

test("needs are kept within limits, and owned parts are matched by name", async () => {
  const call = (async ({ schema: s }) => s.parse({
    use: "gaming", budget: 12, resolution: null, quiet: true, small: false, wifi: false, ramGb: 9999, storageGb: null, wishes: "x".repeat(900),
    owned: [{ kind: "gpu", name: "karta" }, { kind: "case", name: "Stara" }, { kind: "psu", name: " " }], question: null,
  })) as ModelCall;
  const { needs, owned, question } = await readNeeds(call, PARTS, "tekst");
  expect(needs).toMatchObject({ budget: null, ramGb: 256 });
  expect(question).toContain("od 500 zł");
  expect(needs.wishes).toHaveLength(600);
  expect(owned).toEqual({ gpu: { id: "gpu", owned: true }, case: { unlisted: "Stara" } });
});
