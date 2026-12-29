import { hops, linked, problems } from "agent-graph";
import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { propose, revise, understand } from "../server/service";
import { needs } from "@/testing/parts";
import { GRAPH } from "./graph";
import { type Step, throughHub } from "./trace";

test("the graph names real files and all API routes, and is drawn without faults", () => {
  expect(problems(GRAPH)).toEqual([]);
  for (const file of GRAPH.nodes.flatMap((n) => n.code ?? [])) expect([file, existsSync(file)]).toEqual([file, true]);
  expect(readdirSync("src/app/api").map((d) => `api-${d}`).sort()).toEqual(GRAPH.nodes.filter((n) => n.id.startsWith("api-")).map((n) => n.id).sort());
});

test("every step of a real run follows links of the graph", async () => {
  process.env.MODEL = "fake:demo";
  const wanted = needs({ budget: 20_000 });
  const read = await understand("Komputer do gier w 1440p, do 20000 zł");
  const made = await propose(wanted, {}, { "cpu-amd-ryzen-5-7600x": 900 });
  if (!("proposals" in made)) throw new Error("no builds");
  const first = made.proposals[0]!;
  const changed = await revise(wanted, {}, {}, first.build, first.name, "ciszej");
  const short = await propose(needs({ budget: 2000 }), {}, {});
  const steps: Step[] = [...read.trace, ...made.trace, ...changed.trace, ...short.trace];
  expect("shortage" in short).toBe(true);
  expect(made.trace.filter((s) => s.title === "Model wybiera części")).toHaveLength(2);
  const inHub = [...read.trace, ...made.trace, ...changed.trace, ...short.trace].map(throughHub);
  expect(inHub.flatMap((s) => s.path)).not.toContain("screen");
  for (const s of [...steps, ...inHub]) for (const hop of hops(s.path)) expect([s.title, hop, linked(GRAPH, hop)]).toEqual([s.title, hop, true]);
  expect(JSON.stringify(steps)).not.toContain("1440p");
});
