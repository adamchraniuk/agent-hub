import { afterAll, beforeAll, expect, test } from "bun:test";
import { hops, linked } from "agent-graph";
import type { Trial } from "pc-drawing";
import { POST as budgets } from "@/app/api/agent/budgets/route";
import { POST as chat } from "@/app/api/agent/chat/route";
import { signedIn, signedOut } from "@/testing/people";
import { GRAPH } from "../flow/graph";
import { about } from "./about";
import type { ChatCards } from "./cards";

beforeAll(signedIn);
afterAll(signedOut);
process.env.MODEL = "fake:demo";

const post = (route: (request: Request) => Promise<Response>, body: unknown) => route(new Request("http://127.0.0.1/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
async function say(body: object) {
  const response = await post(chat, body);
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return { status: response.status, steps: of("data-step").map((c) => c.data), data: of("data-pcBuilds").at(-1)?.data as ChatCards | undefined, artifacts: of("data-artifact").map((c) => c.data), text: of("text-delta").map((c) => c.delta).join(" ") };
}
const made = async () => (await say({ text: "Komputer do gier w 1440p do 12000 zł", last: null })).data!;
const tried = async (last: ChatCards, name = last.cards[0]!.name) => (await (await post(budgets, { last, name })).json()) as Trial;
const words = "Weź budżet";

test("the build that a person takes is the one from the trial, part by part, and no model is asked", async () => {
  expect((await about()).acts).toBe(true);
  const last = await made();
  const trial = await tried(last);
  const at = trial.steps.findIndex(({ offered }) => offered);
  const step = trial.steps[at]!;
  const shown = trial.builds[step.build!]!;
  process.env.MODEL = "none:none";
  const taken = await say({ text: words, last, artifact: "k1", act: { take: "budget", name: trial.name, budget: step.budget, seen: shown.seen } }).finally(() => { process.env.MODEL = "fake:demo"; });
  expect(taken.data!.cards[0]!.lines).toEqual(shown.lines);
  expect(taken.data!.cards[0]!.total).toBe(shown.total);
  expect([taken.data!.needs.budget, taken.data!.chosen]).toEqual([step.budget, trial.name]);
  expect(taken.data!.cards[1]!.lines).toEqual(last.cards[1]!.lines);
  expect(taken.artifacts).toMatchObject([{ kind: "pcBuilds", key: "k1" }]);
  for (const { title, path } of taken.steps) for (const hop of hops(path)) expect([title, hop, linked(GRAPH, hop)]).toEqual([title, hop, true]);
  const again = await tried(taken.data!);
  expect(again.steps[again.start]!.budget).toBe(step.budget);
});

test("a build that no longer fits the conversation is refused in a sentence and makes no version", async () => {
  const last = await made();
  const trial = await tried(last);
  const step = trial.steps.find(({ offered }) => offered)!;
  const act = { take: "budget", name: trial.name, budget: step.budget, seen: trial.builds[step.build!]!.seen };
  for (const asked of [{ last: null, act }, { last, act: { ...act, seen: "other" } }, { last, act: { ...act, name: "Nie ma" } }, { last, act: { ...act, budget: trial.steps[trial.start]!.budget } }]) {
    const answer = await say({ text: words, ...asked });
    expect([answer.data, answer.artifacts]).toEqual([undefined, []]);
    expect(answer.text).toContain("Nic nie zmieniłem");
  }
  for (const wrong of [{ ...act, build: {} }, { ...act, take: "all" }, { ...act, budget: 1 }]) expect((await say({ text: words, last, act: wrong })).status).toBe(400);
});

test("the trial refuses a name that is not there", async () => {
  expect((await post(budgets, { last: await made(), name: "Nie ma" })).status).toBe(400);
});
