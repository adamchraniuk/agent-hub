import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runEvaluation } from "evals/server";
import { searchEval } from "./search.ts";

test("the search finds no less than in its baseline", async () => {
  const root = await mkdtemp(join(tmpdir(), "search-"));
  try {
    await cp(join(import.meta.dir, "../../../evals/search"), join(root, "evals/search"), { recursive: true });
    const lines: string[] = [];
    const code = await runEvaluation(searchEval, {}, { root, log: (line) => lines.push(line) });
    const said = lines.join("\n");
    expect(said).toMatch(/Result: 0 regression, .* 0 new, 0 removed, 0 not run,/);
    expect(code).toBe(0);
  } finally {
    await rm(root, { recursive: true });
  }
});
