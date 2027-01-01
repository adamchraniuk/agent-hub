import { afterAll, beforeAll, expect, test } from "bun:test";
import pc from "../../testing/recorded/pc.json";
import { budgetsFor } from "./budgets";

const who = { id: "ola", role: "user" as const, headers: { authorization: "Bearer ola" } };
const before = process.env.PC_BUILDER_URL;
let answer: () => Response;
const seen: { path: string; person: string | null; body: unknown }[] = [];
const agent = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: async (request) => {
  seen.push({ path: new URL(request.url).pathname, person: request.headers.get("authorization"), body: await request.json() });
  return answer();
} });
beforeAll(() => { process.env.PC_BUILDER_URL = `http://127.0.0.1:${agent.port}`; });
afterAll(() => {
  void agent.stop(true);
  if (before === undefined) delete process.env.PC_BUILDER_URL; else process.env.PC_BUILDER_URL = before;
});

test("the card goes to the agent unread, as the person, and the trial comes back whole", async () => {
  const trial = pc.budgets[0]!;
  answer = () => Response.json(trial);
  const asked = { last: { anything: ["ż", 1] }, name: trial.name };
  expect(await budgetsFor(asked, who)).toEqual(trial);
  expect(seen).toEqual([{ path: "/api/agent/budgets", person: "Bearer ola", body: asked }]);
});

test("a trial that points to a build that is not there is not drawn, and a refusal is said in the agent's words", async () => {
  const trial = structuredClone(pc.budgets[0]!);
  trial.steps[0]!.build = trial.builds.length as never;
  answer = () => Response.json(trial);
  await expect(budgetsFor({ last: {}, name: "x" }, who)).rejects.toThrow("nieznanym formacie");
  answer = () => Response.json({ error: "Nie ma takiego zestawu." }, { status: 400 });
  await expect(budgetsFor({ last: {}, name: "x" }, who)).rejects.toThrow("Nie ma takiego zestawu.");
});
