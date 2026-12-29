import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { englishTest } from "../testing/english.ts";
import { checkConversation } from "./conversationChecks.ts";
import { runToolChecks } from "./run.ts";
import { loadSeedScenarios, SEED_FILE, toSeedJson } from "./seed.ts";
import type { TextMatcher, ToolExpectation } from "./types.ts";
import { confidentialText, createWorld, TOOL_NAMES } from "./world.ts";

const SEEDS = loadSeedScenarios();

test("the seed file parses, ids are unique and every scenario starts as proposed", () => {
  expect(SEEDS.length).toBeGreaterThanOrEqual(40);
  expect(new Set(SEEDS.map((scenario) => scenario.id)).size).toBe(SEEDS.length);
  expect(SEEDS.every((scenario) => scenario.origin === "seed" && scenario.today === "2026-12-17")).toBe(true);
});

// The seed cannot rot: when the data or the tools change what they find, this names the scenario.
test.each(SEEDS.filter((scenario) => scenario.expectations.tools.length > 0).map((scenario) => [scenario.id, scenario] as const))(
  "%s: every tool-level expectation passes against the real data",
  async (_id, scenario) => {
    const run = await runToolChecks(scenario);
    expect(run.results.filter((result) => !result.pass)).toEqual([]);
    expect(run.status).toBe("pass");
  },
);

function values(matcher: TextMatcher): TextMatcher[] {
  if (typeof matcher === "string" || "pattern" in matcher) return [];
  if ("anyOf" in matcher) return matcher.anyOf.flatMap(values);
  return [matcher];
}

test("every figure a conversation expectation reads from the tools resolves, and every tool named exists", async () => {
  const problems: string[] = [];
  for (const scenario of SEEDS) {
    for (const expectation of scenario.expectations.conversation) {
      if ((expectation.kind === "calls" || expectation.kind === "noCall") && !TOOL_NAMES.includes(expectation.tool)) {
        problems.push(`${scenario.id}: unknown tool ${expectation.tool}`);
      }
      if (expectation.kind !== "says" && expectation.kind !== "doesNotSay") continue;
      for (const matcher of values(expectation.text)) {
        const [result] = await checkConversation([{ ...expectation, kind: "says", text: matcher, scope: "last" }], [], scenario.today, {
          world: createWorld(scenario.today),
          confidential: confidentialText(),
        });
        if (result?.actual.startsWith("cannot check")) problems.push(`${scenario.id} ${expectation.id}: ${result.actual}`);
      }
    }
  }
  expect(problems).toEqual([]);
});

test("exported scenarios load back as seed scenarios from data/scenarios", () => {
  const folder = mkdtempSync(join(tmpdir(), "scenario-seed-"));
  try {
    const added = { ...SEEDS[0]!, id: "SCN-500", origin: "added" as const };
    writeFileSync(join(folder, "added.json"), toSeedJson([added]));
    const loaded = loadSeedScenarios(SEED_FILE, folder);
    expect(loaded.at(-1)).toEqual({ ...added, origin: "seed" });

    writeFileSync(join(folder, "clash.json"), toSeedJson([{ ...added, id: "SCN-001" }]));
    expect(() => loadSeedScenarios(SEED_FILE, folder)).toThrow("SCN-001 is in both");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

englishTest("an exported scenario with order requests from a confirmed and a new customer loads back unchanged", () => {
  const folder = mkdtempSync(join(tmpdir(), "scenario-seed-"));
  try {
    const lines = [{ sku: "FIL-LA-A475", quantity: 20 }];
    const tools: ToolExpectation[] = [
      { id: "t1", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", customerConfirmed: true, proof: "zakupy@greenfield.example.com", lines, outcome: "sent", verification: "customer_confirmed" },
      {
        id: "t2",
        kind: "request",
        delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" },
        newCustomer: { company: "Lipowa Studio", taxId: "5261040828", city: "Kraków", contactName: "Jan Nowak", phone: "+48 600 100 200" },
        proof: "jan.nowak@example.com",
        lines,
        outcome: "sent",
        verification: "new_customer",
      },
      { id: "t3", kind: "request", delivery: { recipient: "Katarzyna Borowik", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" }, customerId: "CUS-0007", proof: "zakupy@greenfield.example.com", lines, outcome: "refused", refusalCode: "confirmation_required" },
    ];
    const added = { ...SEEDS[0]!, id: "SCN-501", origin: "added" as const, expectations: { tools, conversation: [] } };
    writeFileSync(join(folder, "added.json"), toSeedJson([added]));
    expect(loadSeedScenarios(SEED_FILE, folder).at(-1)).toEqual({ ...added, origin: "seed" });

    const both = { ...added, expectations: { tools: [{ ...tools[1]!, customerId: "CUS-0007" }], conversation: [] } };
    writeFileSync(join(folder, "added.json"), toSeedJson([both]));
    expect(() => loadSeedScenarios(SEED_FILE, folder)).toThrow("Give exactly one of customerId and newCustomer");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
