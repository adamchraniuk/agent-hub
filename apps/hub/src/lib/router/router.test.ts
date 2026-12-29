import { expect, test } from "bun:test";
import type { HubMessage, Matter } from "../contract";
import cases from "./cases.json";
import { exactly, route } from "./index";

const user = (id: string, text: string): HubMessage => ({ id, role: "user", parts: [{ type: "text", text }] });
const from = (agentId: string, parts: HubMessage["parts"] = [{ type: "text", text: "Odpowiedź." }]): HubMessage => ({ id: `a-${agentId}`, role: "assistant", metadata: { agentId, runId: "r" } as HubMessage["metadata"], parts });
const talk = (c: { text: string; active: string | null }) => [...(c.active ? [user("u0", "Wcześniej"), from(c.active)] : []), user("u1", c.text)];
const never = new AbortController().signal;

for (const c of cases.filter((c) => !["two", "hub-model", "place"].includes(c.kind))) {
  test(`keywords: ${c.kind}: ${c.text}`, async () => {
    const [{ route: decision }, ...others] = (await route(talk(c), {}, never, null)) as [Matter, ...Matter[]];
    expect(others).toEqual([]);
    expect(decision.agentId ?? (decision.decision === "self" ? "hub" : decision.decision)).toBe(c.expected as never);
    if (c.active && c.expected === c.active) expect(decision.decision).toBe("stay");
  });
}

const ENGLISH: [string, string][] = [
  ["I need 30 reams of A4 paper", "northdesk"], ["Which toner fits a Brother HL-L2350DW?", "northdesk"], ["Order 10 packs of staples", "northdesk"],
  ["A gaming PC for 1440p, up to 9000 zł", "pc-builder"], ["I want a quiet computer with a better graphics card", "pc-builder"],
  ["Find the plot: Białystok, Słonimska 1", "parcel"], ["Lay out a detached house with a terrace", "parcel"],
  ["Translate into Polish: Please order paper for the garden", "writing"], ["Correct the mistakes: Yesterday I goed to the shop", "writing"],
  ["Hello!", "hub"], ["What can you do?", "hub"], ["What services do you offer?", "hub"], ["Stop the plot project", "hub"], ["What is the weather like?", "none"],
  ["Order 10 reams of paper and build a computer for the office up to 5000 zł", "northdesk+pc-builder"], ["I have a plot and I want a garden on it", "parcel"],
];
for (const [text, expected] of ENGLISH) {
  test(`keywords in English: ${text}`, async () => {
    expect((await route([user("u", text)], {}, never, null)).map(({ route: r }) => r.agentId ?? (r.decision === "self" ? "hub" : r.decision)).join("+")).toBe(expected);
  });
}

test("a manual choice wins over the text", async () => {
  expect(await route([user("u", "papier A4")], { agentId: "pc-builder" }, never, null)).toMatchObject([{ route: { agentId: "pc-builder", by: "rule" } }]);
});

const says = (value: object) => (async () => value) as never;
const matter = (target: string, text = "") => ({ target, text, reason: "x" });

test("the model decides, and keywords replace it when it fails", async () => {
  const messages = [user("u", "Potrzebuję 30 ryz papieru")];
  expect(await route(messages, {}, never, says({ matters: [matter("parcel")], question: null }))).toMatchObject([{ route: { agentId: "parcel", by: "model" } }]);
  expect(await route(messages, {}, never, says({ matters: [matter("unclear")], question: "Co?" }))).toMatchObject([{ route: { decision: "clarify", agentId: null, question: "Co?" } }]);
  const log = console.error;
  console.error = () => {};
  expect(await route(messages, {}, never, async () => { throw new Error("limit"); })).toMatchObject([{ route: { agentId: "northdesk", by: "rules-fallback" } }]);
  console.error = log;
});

const both = "Zamów 10 ryz papieru A4 i złóż komputer do biura do 5000 zł";
test("keywords split a message between agents in its order", async () => {
  expect((await route([user("u", both)], {}, never, null)).map((m) => [m.route.agentId, m.text])).toEqual([["northdesk", "Zamów 10 ryz papieru A4"], ["pc-builder", "złóż komputer do biura do 5000 zł"]]);
});

for (const c of cases.filter((c) => c.kind === "two")) {
  test(`keywords: two: ${c.text}`, async () => expect((await route(talk(c), {}, never, null)).map((m) => m.route.agentId).join("+")).toBe(c.expected));
}

test("the model splits a message; an agent gets the whole message when its part is not in the user's words", async () => {
  const split = await route([user("u", both)], {}, never, says({ matters: [matter("northdesk", "Zamów 10 ryz papieru A4"), matter("pc-builder", "Złóż komputer za 9000 zł"), matter("northdesk", "papieru"), matter("none", "x")], question: null }));
  expect(split.map((m) => [m.route.agentId, m.text])).toEqual([["northdesk", "Zamów 10 ryz papieru A4"], ["pc-builder", both]]);
});

test("the part of a split message is cut from the user's own words", () => {
  const said = "Zamów papier, a potem przetłumacz: „Dzień dobry,\nczekam!” Dziękuję.";
  expect(exactly("przetłumacz dzień dobry czekam", said)).toBe("przetłumacz: „Dzień dobry,\nczekam!”");
  expect(exactly("zamów czekam", said)).toBeNull();
});
