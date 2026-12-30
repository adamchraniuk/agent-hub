import { afterAll, beforeAll, expect, test } from "bun:test";
import { POST } from "@/app/api/agent/chat/route";
import { readCommand } from "../agent/command";
import { hops, linked } from "agent-graph";
import { GRAPH } from "../flow/graph";
import { about } from "./about";
import type { ChatCards } from "./cards";
import { signedIn, signedOut } from "@/testing/people";

beforeAll(signedIn);
afterAll(signedOut);

process.env.MODEL = "fake:demo";
const post = (body: unknown) => POST(new Request("http://127.0.0.1/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
async function say(text: string, last: ChatCards | null = null, selected?: string, artifact?: string) {
  const response = await post({ text, last, selected, artifact });
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return { status: response.status, steps: of("data-step").map((c) => c.data), data: of("data-pcBuilds").at(-1)?.data as ChatCards, artifacts: of("data-artifact").map((c) => c.data), text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error") };
}

test("a chat asks for the budget, builds, answers a question and changes one build", async () => {
  const first = await say("Komputer do gier w 1440p");
  expect([first.text, first.data.cards]).toEqual(["Ile możesz wydać?", []]);
  const built = await say("do 20000 zł", first.data);
  expect(built.data.cards.map((c) => c.name)).toEqual(["Najwięcej mocy w budżecie", "Cichy i z zapasem"]);
  expect(built.data.cards[0]!.lines.find((l) => l.kind === "Procesor")!.price).toEndWith(" zł");
  expect(built.data.needs).toMatchObject({ use: "gaming", resolution: "1440p", budget: 20_000 });
  const asked = await say("Która karta jest w środku?", built.data);
  expect([asked.data, asked.text]).toEqual([undefined as never, "Odpowiedź testowa, bez modelu."]);
  const changed = await say("Ciszej, budżet 15000 zł", built.data, "Cichy i z zapasem");
  expect(changed.data.needs.budget).toBe(15_000);
  expect(changed.data.proposals![0]).toEqual(built.data.proposals![0]!);
  expect(changed.text).toContain("**Cichy i z zapasem**");
  const other = await say("Nowy komputer do biura do 9000 zł", changed.data);
  expect(other.data.needs).toMatchObject({ use: "office", budget: 9000 });
  for (const s of [first, built, asked, changed, other].flatMap((x) => x.steps)) for (const hop of hops(s.path)) expect([s.title, hop, linked(GRAPH, hop)]).toEqual([s.title, hop, true]);
  expect(changed.steps.map((s) => s.title)).toContain("Model rozumie polecenie");
});

test("a build picked in words is chosen, stays chosen for the next change, and no part changes", async () => {
  const { data } = await say("Komputer do gier w 1440p do 20000 zł");
  const picked = await say("Biorę Cichy i z zapasem", data);
  expect(picked.text).toStartWith("Wybrany: **Cichy i z zapasem**");
  expect(picked.data).toEqual({ ...data, chosen: "Cichy i z zapasem" });
  const changed = await say("Ciszej, budżet 15000 zł", picked.data);
  expect(changed.data.proposals![0]).toEqual(data.proposals![0]!);
});

test("a change gives back the key of the build, a new computer has none, and an answer without a build is no artifact", async () => {
  const asked = await say("Komputer do gier w 1440p");
  expect(asked.artifacts).toEqual([]);
  const built = await say("do 20000 zł", asked.data);
  expect(built.artifacts).toEqual([{ kind: "pcBuilds", name: `Komputer: ${built.data.summary}` }]);
  const next = async (text: string) => (await say(text, built.data, undefined, "k1")).artifacts;
  expect(await next("Ciszej, budżet 15000 zł")).toEqual([{ kind: "pcBuilds", key: "k1", name: expect.stringMatching(/15.000 zł/) }]);
  expect(await next("Biorę Cichy i z zapasem")).toMatchObject([{ key: "k1" }]);
  expect(await next("Która karta jest w środku?")).toEqual([]);
  expect(await next("Nowy komputer do biura do 9000 zł")).toEqual([{ kind: "pcBuilds", name: expect.stringMatching(/9000 zł/) }]);
});

test("a budget that is too small shows the cheapest build, and a higher amount completes the description", async () => {
  const short = await say("Komputer do gier do 2000 zł");
  expect(short.data.cards).toHaveLength(1);
  expect(short.text).toContain("brakuje");
  expect((await say("dobrze, 20000 zł", short.data)).data.proposals).toHaveLength(2);
});

test("code adds a difference to the budget, and the model only copies it", async () => {
  const read = async (answer: object, budget: number | null = 9000) => (await readCommand((async () => ({ action: "change", budget: null, budgetChange: null, build: null, answer: null, ...answer })) as never, { shown: "", builds: [], budget }, "x")).budget;
  expect([await read({ budgetChange: 1000 }), await read({ budgetChange: -500 }), await read({ budget: 8000 }), await read({}), await read({ budgetChange: 1000 }, null)]).toEqual([10_000, 8500, 8000, null, null]);
  expect(await read({ budget: 1000, budgetChange: 1000 })).toBe(10_000);
  const { data } = await say("Komputer do gier do 20000 zł");
  expect((await say("Daj 1000 zł więcej", data)).data.needs.budget).toBe(21_000);
  expect((await say("1500 zł mniej", data)).data.needs.budget).toBe(18_500);
  const short = await say("Komputer do gier do 2000 zł");
  expect((await say("18000 zł więcej", short.data)).data.needs.budget).toBe(20_000);
});

test("a budget outside the limits is refused in words, and nothing is built with another amount", async () => {
  const first = await say("Komputer do gier do 300 zł");
  expect([first.text, first.data.needs.budget, first.data.cards]).toEqual([expect.stringMatching(/od 500 zł do 100.000 zł.*300 zł/), null, []]);
  const built = await say("20000 zł", first.data);
  expect([built.data.needs.budget, built.data.question, built.data.proposals!.length]).toEqual([20_000, null, 2]);
  const changed = await say("Budżet 300 zł", built.data);
  expect([changed.data, changed.text]).toEqual([undefined as never, expect.stringContaining("od 500 zł")]);
  const other = await say("Nowy komputer do biura do 200000 zł", built.data);
  expect([other.data.needs, other.text]).toEqual([expect.objectContaining({ use: "office", budget: null }), expect.stringContaining("od 500 zł")]);
});

test("data in another shape is refused", async () => {
  expect((await post({ text: "x", last: { needs: {} } })).status).toBe(400);
  expect((await post({ text: "", last: null })).status).toBe(400);
});

test("an answer with a number that is not on the screen is not shown", async () => {
  const ask = (answer: string) => readCommand((async () => ({ action: "question", budget: null, budgetChange: null, build: "x", answer })) as never, { shown: "Karta: 1 234,50 zł, 12 GB", builds: ["A"], budget: null }, "ile?");
  expect((await ask("Karta kosztuje 1234,50 zł.")).answer).toBe("Karta kosztuje 1234,50 zł.");
  expect(await ask("Zagrasz w 144 klatkach.")).toMatchObject({ build: null, answer: null });
});

test("the description of the agent draws a whole graph", async () => {
  const { graph, example, model } = await about();
  const ids = new Set(graph.nodes.map((n) => n.id));
  expect(graph.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
  expect(example.steps.length).toBeGreaterThan(5);
  expect(model.ready).toBe(true);
});

test("a change to a budget that is too small leaves the builds and the choice as they are", async () => {
  const { data } = await say("Komputer do gier w 1440p do 20000 zł");
  const picked = await say("Biorę Cichy i z zapasem", data);
  const short = await say("Budżet 2000 zł", picked.data, undefined, "k1");
  expect([short.data, short.artifacts]).toEqual([undefined as never, []]);
  expect(short.text).toContain("Twoje zestawy zostają bez zmian");
  const higher = await say("dobrze, 15000 zł", picked.data, undefined, "k1");
  expect(higher.data.chosen).toBe("Cichy i z zapasem");
  expect(higher.data.proposals![0]).toEqual(data.proposals![0]!);
});

test("the beginning of a long description counts too", async () => {
  const long = await say(`Komputer do biura do 9000 zł. ${"Ma stać pod biurkiem. ".repeat(150)}`);
  expect(long.data.needs).toMatchObject({ use: "office", budget: 9000 });
  const first = await say(`Komputer do biura. ${"Ma stać pod biurkiem. ".repeat(175)}`);
  expect((await say("do 9000 zł", first.data)).data.needs).toMatchObject({ use: "office", budget: 9000 });
});

test("a card with longer texts than the app writes is refused", async () => {
  const { data } = await say("Komputer do gier do 20000 zł");
  const [one, ...rest] = data.proposals!;
  expect((await say("Ciszej", { ...data, proposals: [{ ...one!, reasons: { cpu: "a".repeat(10_000) } }, ...rest] })).status).toBe(400);
});
