import { afterAll, beforeAll, expect, test } from "bun:test";
import { POST } from "@/app/api/agent/chat/route";
import { readCommand } from "../agent/command";
import { hops, LINKS, linkKey } from "../flow/graph";
import { about } from "./about";
import type { ChatCards } from "./cards";
import { signedIn, signedOut } from "@/testing/people";

beforeAll(signedIn);
afterAll(signedOut);

process.env.MODEL = "fake:demo";
const post = (body: unknown) => POST(new Request("http://127.0.0.1/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
async function say(text: string, last: ChatCards | null = null, selected?: string) {
  const response = await post({ text, last, selected });
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return { status: response.status, steps: of("data-step").map((c) => c.data), data: of("data-pcBuilds").at(-1)?.data as ChatCards, text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error") };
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
  const known = new Set(LINKS.map((l) => linkKey(l.from, l.to)));
  for (const s of [first, built, asked, changed, other].flatMap((x) => x.steps)) for (const [a, b] of hops(s.path)) expect([s.title, a, b, known.has(linkKey(a, b))]).toEqual([s.title, a, b, true]);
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

test("a budget that is too small shows the cheapest build, and a higher amount completes the description", async () => {
  const short = await say("Komputer do gier do 2000 zł");
  expect(short.data.cards).toHaveLength(1);
  expect(short.text).toContain("brakuje");
  expect((await say("dobrze, 20000 zł", short.data)).data.proposals).toHaveLength(2);
});

test("data in another shape is refused", async () => {
  expect((await post({ text: "x", last: { needs: {} } })).status).toBe(400);
  expect((await post({ text: "", last: null })).status).toBe(400);
});

test("an answer with a number that is not on the screen is not shown", async () => {
  const ask = (answer: string) => readCommand((async () => ({ action: "question", budget: null, build: "x", answer })) as never, { shown: "Karta: 1 234,50 zł, 12 GB", builds: ["A"] }, "ile?");
  expect((await ask("Karta kosztuje 1234,50 zł.")).answer).toBe("Karta kosztuje 1234,50 zł.");
  expect(await ask("Zagrasz w 144 klatkach.")).toMatchObject({ build: null, answer: expect.stringContaining("Nie mam tej informacji") });
});

test("the description of the agent draws a whole graph", async () => {
  const { graph, example, model } = await about();
  const ids = new Set(graph.nodes.map((n) => n.id));
  expect(graph.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
  expect(example.steps.length).toBeGreaterThan(5);
  expect(model.ready).toBe(true);
});
