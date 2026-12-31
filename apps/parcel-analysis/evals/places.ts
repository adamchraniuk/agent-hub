import { endUsage, evalUsage } from "model-usage";
import { resolveCall } from "../src/lib/agent/model";
import { readPlace } from "../src/lib/agent/place";
import cases from "./places.json";

/** Asks the real model which place a message names, each twice. Uses the limit of the Claude login or the API key. */
const spec = process.env.COMMAND_MODEL?.trim() || "claude-code:haiku";
evalUsage();
const call = resolveCall(spec, process.env, "place");
const KEYS = ["city", "street", "number", "precinct", "plot", "onlyPlace"] as const;
const jobs = [...cases, ...cases] as (Partial<Record<(typeof KEYS)[number], string | boolean>> & { text: string; others?: string[] })[];
const total = jobs.length;
let right = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let c = jobs.shift(); c; c = jobs.shift()) {
    const got = await readPlace(call, c.text).catch((e: Error) => e.message);
    const ok = typeof got !== "string" && (got.others ?? []).join() === (c.others ?? []).join() && KEYS.every((k) => (got[k] ?? null) === (c[k] ?? null));
    if (ok) right++;
    else console.log("WRONG", JSON.stringify(c), "=>", JSON.stringify(got));
  }
}));
console.log(`${spec}: ${right}/${total}`);
await endUsage();
