import { endUsage, evalUsage } from "model-usage";
import { route } from "../src/lib/router";
import { type RouterCase, savedCases } from "../src/lib/cases";
import known from "../src/lib/router/cases.json";
import type { HubMessage } from "../src/lib/contract";

type Case = { kind: string; text: string; active: string | null; expected: string; open?: boolean };
/** The cases of the project and the ones made in the hub from bad answers. */
const cases: Case[] = [...known, ...savedCases<RouterCase>("router")];

/** Runs the router model on each case twice. Uses the limit of the Claude login or the API key. */
const REPEAT = 2;
const PARALLEL = 4;
evalUsage();
const BEFORE: Record<string, [string, string]> = {
  northdesk: ["Potrzebuję 30 ryz papieru A4", "Papier wyślemy jutro, 567 zł netto. Zamówić?"], "pc-builder": ["Komputer do gier do 9000 zł", "Gotowe dwa zestawy. Napisz, co zmienić."], parcel: ["Pokaż działkę 206101_1.0002.506/19", "Działka ma 1226 m². Warianty są gotowe."],
  writing: ["Popraw: Jutro bedzie wolne", "Poprawki: 1. Powód jest na karcie."],
  invoices: ["Czego brakuje w fakturach Kwarcowej Piekarni za listopad?", "Brakuje faktury od Telekom Świerszcz. VAT na fakturze OZ/11/2026/56 się nie zgadza."],
};
const talk = (c: Case): HubMessage[] => {
  const before = c.active ? BEFORE[c.active]! : null;
  return [
    ...(before ? [{ id: "u0", role: "user", parts: [{ type: "text", text: before[0] }] }, { id: "a0", role: "assistant", metadata: { agentId: c.active, runId: "r" }, parts: [{ type: "text", text: before[1] }] }] : []),
    { id: "u1", role: "user", parts: [{ type: "text", text: c.text }] },
  ] as HubMessage[];
};

const jobs = cases.flatMap((c) => Array.from({ length: REPEAT }, () => c));
const results: { c: Case; got: string; by: string; ms: number }[] = [];
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let c = jobs.shift(); c; c = jobs.shift()) {
    const found = (await route(talk(c), { parcelOpen: c.open }, new AbortController().signal)).map((m) => m.route);
    results.push({ c, got: found.map((d) => d.agentId ?? (d.decision === "self" ? "hub" : d.decision)).join("+"), by: found[0]!.by, ms: found[0]!.ms });
  }
}));
const right = results.filter((r) => r.got === r.c.expected);
const model = results.filter((r) => r.by === "model").map((r) => r.ms).toSorted((a, b) => a - b);
const at = (p: number) => ((model[Math.min(model.length - 1, Math.floor(model.length * p))] ?? 0) / 1000).toFixed(1);
console.log(`${process.env.ROUTER_MODEL ?? "claude-code:haiku"}: ${right.length}/${results.length} right, p50 ${at(0.5)} s, p95 ${at(0.95)} s, fallbacks ${results.filter((r) => r.by === "rules-fallback").length}`);
for (const kind of new Set(cases.map((c) => c.kind))) { const of = results.filter((r) => r.c.kind === kind); console.log(`  ${kind}: ${of.filter((r) => r.got === r.c.expected).length}/${of.length}`); }
for (const r of results.filter((r) => r.got !== r.c.expected)) console.log(`  WRONG [${r.c.kind}, active ${r.c.active ?? "-"}] "${r.c.text}": ${r.got}, expected ${r.c.expected}`);
await endUsage();
