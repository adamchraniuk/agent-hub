import { readFile } from "node:fs/promises";
import { z } from "zod";
import { config } from "../config";
import type { EvalView } from "../contract";
import { AGENT_NAMES } from "../contract";
import { askAgent } from "../http";

export async function markdownEvals(source: string, title: string, path: string): Promise<EvalView> {
  try {
    return { source, title, meta: path, markdown: await readFile(config.agentFile(path), "utf8") };
  } catch {
    return { source, title, missing: `Nie ma pliku ${path}.` };
  }
}

const pcState = z.object({
  quality: z.object({ date: z.string(), model: z.string(), cases: z.array(z.object({ text: z.string(), wrong: z.array(z.string()), prices: z.array(z.number()), good: z.number(), corrections: z.number(), seconds: z.number() })) }).nullable(),
});
export async function pcEvals(): Promise<EvalView[]> {
  const { quality } = await askAgent(`${config.pcBuilder()}/api/state`, AGENT_NAMES["pc-builder"], pcState);
  if (!quality) return [{ source: "pc-builder", title: "Opisy klientów", missing: "Agent nie ma zapisanych wyników. Uruchom `bun run eval` w jego folderze." }];
  return [{
    source: "pc-builder", title: "Opisy klientów", meta: `${quality.model}, ${quality.date}. Zestaw jest dobry, gdy spełnia wszystkie reguły.`,
    rows: quality.cases.map((c) => ({ subject: c.text, passed: c.good, total: Math.max(c.prices.length, c.good), note: [`${c.seconds} s`, `poprawki: ${c.corrections}`, ...(c.wrong.length ? [`źle odczytane: ${c.wrong.join(", ")}`] : [])].join(" · ") })),
  }];
}
