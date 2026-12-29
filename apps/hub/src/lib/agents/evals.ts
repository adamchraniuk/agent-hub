import { readFile } from "node:fs/promises";
import { say } from "language";
import { z } from "zod";
import { config } from "../config";
import type { Acting, EvalView } from "../contract";
import { agentNames } from "../contract";
import { askAgent } from "../http";

export async function markdownEvals(source: string, title: string, path: string): Promise<EvalView> {
  try {
    return { source, title, meta: path, markdown: await readFile(config.agentFile(path), "utf8") };
  } catch {
    return { source, title, missing: say(`Nie ma pliku ${path}.`, `There is no file ${path}.`) };
  }
}

const pcState = z.object({
  quality: z.object({ date: z.string(), model: z.string(), cases: z.array(z.object({ text: z.string(), wrong: z.array(z.string()), prices: z.array(z.number()), good: z.number(), corrections: z.number(), seconds: z.number() })) }).nullable(),
});
export async function pcEvals({ headers }: Acting): Promise<EvalView[]> {
  const { quality } = await askAgent(`${config.pcBuilder()}/api/state`, agentNames(say)["pc-builder"], pcState, { headers });
  if (!quality) return [{ source: "pc-builder", title: say("Opisy klientów", "Descriptions by customers"), missing: say("Agent nie ma zapisanych wyników. Uruchom `bun run eval` w jego folderze.", "The agent has no saved results. Run `bun run eval` in its folder.") }];
  return [{
    source: "pc-builder", title: say("Opisy klientów", "Descriptions by customers"), meta: `${quality.model}, ${quality.date}. ${say("Zestaw jest dobry, gdy spełnia wszystkie reguły.", "A build is good when it meets all rules.")}`,
    rows: quality.cases.map((c) => ({ subject: c.text, passed: c.good, total: Math.max(c.prices.length, c.good), note: [`${c.seconds} s`, `${say("poprawki", "corrections")}: ${c.corrections}`, ...(c.wrong.length ? [`${say("źle odczytane", "read wrong")}: ${c.wrong.join(", ")}`] : [])].join(" · ") })),
  }];
}
