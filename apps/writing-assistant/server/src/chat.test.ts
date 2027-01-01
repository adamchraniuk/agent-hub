import { problems } from "agent-graph";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.ts";
import { GRAPH } from "./graph.ts";
import { textWithout } from "./harness/command.ts";
import { loadRules } from "./harness/prompt.ts";
import { jsonModel, silentModel } from "./harness/testModel.ts";

const rules = loadRules();
const HUB = { origin: "", require: async () => ({ id: "g", role: "guest" as const, name: "", guests: [], viaHub: true }) };
const LOCAL = { "Content-Type": "application/json", Host: "127.0.0.1:3010" };
const linked = new Set(GRAPH.edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));

async function say(answers: unknown[], text: string, last: object | null = null, headers: Record<string, string> = LOCAL, artifact?: string) {
  const { model, prompts } = jsonModel(...answers);
  const app = createApp({ auth: HUB, model: { ok: true, model, spec: "test:model" }, rules, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers, body: JSON.stringify({ text, last, artifact }) }));
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  for (const { data } of chunks.filter((c) => c.type === "data-step")) for (const [i, to] of data.path.slice(1).entries()) expect([data.path[i], to, linked.has(`${data.path[i]}|${to}`)]).toEqual([data.path[i], to, true]);
  return { status: response.status, prompts, steps: chunks.filter((c) => c.type === "data-step").map((c) => c.data.title), card: chunks.find((c) => c.type === "data-text")?.data, artifact: chunks.find((c) => c.type === "data-artifact")?.data, text: chunks.filter((c) => c.type === "text-delta").map((c) => c.delta).join(" ") };
}
const command = (rest: object) => ({ action: "translate", target: null, instruction: "", previous: false, language: "pl", ...rest });

test("the request is cut off, the rest is translated and checked", async () => {
  const done = await say([command({ instruction: "Przetłumacz na angielski:" }), { sourceLanguage: "pl", translation: "Meeting at 10, room 5", notes: '""' }], "Przetłumacz na angielski: Spotkanie o 10, sala 5");
  expect(done.card).toMatchObject({ title: "Tłumaczenie na angielski", result: "Meeting at 10, room 5", notes: "", warnings: [] });
  expect(done.prompts[1]).toContain("Spotkanie o 10, sala 5");
  expect(done.prompts[1]).not.toContain("Przetłumacz na angielski");
});

test("a correction keeps blocked changes out of the result and says why", async () => {
  const done = await say([command({ action: "correct", instruction: "Popraw:" }), { language: "pl", segments: ["Tajny plan na jutro"], changes: [{ before: "pln", after: "plan", reason: "literówka" }], notes: "" }], "Popraw: Tajny pln na 2027");
  expect(done.card.result).toBe("Tajny plan na 2027");
  expect(done.card.changes).toEqual([{ before: "pln", after: "plan", reason: "literówka", blocked: "" }, expect.objectContaining({ before: "2027", blocked: expect.stringContaining("liczba „2027”") })]);
});

test("a message about the previous result works on that result", async () => {
  const done = await say([command({ instruction: "a teraz po angielsku", previous: true }), { sourceLanguage: "pl", translation: "Tomorrow", notes: "" }], "a teraz po angielsku", { title: "x", result: "Jutro" });
  expect(done.prompts[1]).toContain("Jutro");
  expect(done.card.result).toBe("Tomorrow");
});

test("work on the previous result gives back its key, and a text of its own is a new artifact", async () => {
  const last = { title: "x", result: "Jutro" };
  const translated = { sourceLanguage: "pl", translation: "Tomorrow", notes: "" };
  expect((await say([command({ previous: true }), translated], "a teraz po angielsku", last, LOCAL, "k1")).artifact).toEqual({ kind: "text", key: "k1", name: "Tłumaczenie na angielski: Tomorrow" });
  expect((await say([command({ instruction: "Przetłumacz:" }), translated], "Przetłumacz: Jutro", last, LOCAL, "k1")).artifact).toEqual({ kind: "text", name: "Tłumaczenie na angielski: Tomorrow" });
  const long = await say([command({ action: "correct", instruction: "Popraw:" }), { language: "pl", segments: ["Ala ma\nkota. ".repeat(20).trim()], changes: [], notes: "" }], `Popraw: ${"Ala ma\nkota. ".repeat(20)}`);
  expect(long.artifact.name).toStartWith("Poprawiony tekst: Ala ma kota. Ala");
  expect(long.artifact.name.length).toBeLessThan(100);
  expect((await say([command({ action: "other" })], "Napisz wiersz", last, LOCAL, "k1")).artifact).toBeUndefined();
});

test("without a text or with another request the agent says what it can do", async () => {
  expect((await say([command({ instruction: "Popraw", action: "correct" })], "Popraw")).text).toContain("Wklej tekst");
  expect((await say([command({ action: "other" })], "Napisz wiersz")).text).toContain("Umiem przetłumaczyć");
});

test("the text is cut by code, so the model cannot change it", () => {
  expect(textWithout("Popraw: „Ala ma kota”", "Popraw:")).toBe("Ala ma kota");
  expect(textWithout("Ala ma kota. Przetłumacz to", "Przetłumacz to")).toBe("Ala ma kota.");
  expect(textWithout("Popraw: Ala ma kota", "Popraw tekst:")).toBe("Popraw: Ala ma kota");
  expect(textWithout("„A” oraz „B”", "")).toBe("„A” oraz „B”");
});

test("websites, other hosts and other data are refused", async () => {
  for (const extra of [{ Origin: "https://evil.example" }, { Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" }, { Host: "evil.example" }, { "Content-Type": "text/plain" }])
    expect((await say([command({})], "Tak", null, { ...LOCAL, ...extra } as Record<string, string>)).status).toBe(403);
  expect((await say([command({})], " ")).status).toBe(400);
});

test("the longest message with a long card and all skills is read, and a longer body is refused", async () => {
  const skills = Array.from({ length: 10 }, () => ({ name: "x", description: "ż".repeat(300), content: "ż".repeat(6000) }));
  const post = async (last: object) => {
    const app = createApp({ auth: HUB, model: { ok: true, model: jsonModel(command({ action: "other" })).model, spec: "x" }, rules, log: () => {} });
    return (await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: LOCAL, body: JSON.stringify({ text: "ż".repeat(5500), last, skills }) }))).status;
  };
  expect(await post({ result: "ż".repeat(10_000), notes: "ż".repeat(10_000) })).toBe(200);
  expect(await post({ result: "x", notes: "x".repeat(1_100_000) })).toBe(413);
});

test("a silent model ends with a message", async () => {
  const log = console.error;
  console.error = () => {};
  const app = createApp({ auth: HUB, model: { ok: true, model: silentModel(), spec: "x" }, rules, timeoutMs: 20, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: LOCAL, body: JSON.stringify({ text: "Tak", last: null }) }));
  expect(await response.text()).toContain("nie odpowiedział na czas");
  console.error = log;
});

test("the graph names real files and its boxes do not overlap", () => {
  expect(problems(GRAPH)).toEqual([]);
  for (const file of GRAPH.nodes.flatMap((n) => n.code ?? [])) expect([file, existsSync(join(import.meta.dir, "../..", file))]).toEqual([file, true]);
});

test("skills from the hub are added to the rules for the text, and not to the reading of the message", async () => {
  const { model, prompts } = jsonModel(command({ instruction: "Przetłumacz:" }), { sourceLanguage: "pl", translation: "Hello", notes: "" });
  const app = createApp({ auth: HUB, model: { ok: true, model, spec: "test:model" }, rules, log: () => {} });
  const send = (content: string) => app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: LOCAL, body: JSON.stringify({ text: "Przetłumacz: Cześć", last: null, skills: [{ id: "formalnie", version: 2, name: "Formalnie", description: "w listach", content }] }) }));
  await (await send("Write formally.")).text();
  expect(prompts.map((p) => p.includes("Write formally."))).toEqual([false, true]);
  expect(rules.translateSystem).not.toContain("Write formally.");
  expect((await send("x".repeat(6001))).status).toBe(400);
});

const ENGLISH = { ...LOCAL, "Accept-Language": "en" };
const POLISH = /[ąćęłńóśźż„]/i;

test("with English chosen, steps, cards and replies are in English", async () => {
  const translated = await say([command({ language: "en", instruction: "Translate into Polish:", target: "pl" }), { sourceLanguage: "en", translation: "Spotkanie o 10", notes: "" }], "Translate into Polish: Meeting at 10, room 5", null, ENGLISH);
  expect(translated.steps).toEqual(["The model finds the request", "Translation"]);
  expect(translated.card).toMatchObject({ title: "Translation into Polish", warnings: ["number “5”"] });
  expect(translated.text).toContain("something is missing");
  const corrected = await say([command({ language: "en", action: "correct", instruction: "Correct the mistakes:" }), { language: "en", segments: ["A secret plan for tomorrow"], changes: [{ before: "pln", after: "plan", reason: "typo" }], notes: "" }], "Correct the mistakes: A secret pln for 2027", null, ENGLISH);
  expect(corrected.card).toMatchObject({ title: "Corrected text", result: "A secret plan for 2027" });
  expect(corrected.card.changes[1].blocked).toBe("Left out, because this would be lost: number “2027”");
  expect(corrected.text).toBe("Corrections: 1.");
  for (const [answer, text] of [[command({ language: "en", action: "other" }), "Write a poem"], [command({ language: "en", instruction: "Translate" }), "Translate"], [command({ language: "en", action: "correct", instruction: "Correct" }), "Correct"]] as const) {
    const done = await say([answer], text, null, ENGLISH);
    expect(done.text).not.toBe("");
    expect(done.text).not.toMatch(POLISH);
  }
});

test("the model explains in the language of the request, not of the screen or of the text", async () => {
  const explains = async (language: string, message: string, headers: Record<string, string>) => {
    const instruction = message.slice(0, message.indexOf(":") + 1);
    const { prompts } = await say([command({ action: "correct", language, instruction }), { language: "pl", segments: ["Tak"], changes: [], notes: "" }], message, null, headers);
    return prompts[1]!.match(/Language of the reasons and notes: (\w+)/)?.[1];
  };
  expect(await explains("en", "Correct the mistakes: Wczoraj poszłem", LOCAL)).toBe("English");
  expect(await explains("pl", "Popraw: I has a cat", ENGLISH)).toBe("Polish");
  const polish = await say([command({ instruction: "Przetłumacz" })], "Przetłumacz", null, ENGLISH);
  expect([polish.text, polish.steps]).toEqual(["Wklej tekst, który mam przetłumaczyć.", ["The model finds the request"]]);
});

test("an English request is cut off like a Polish one", () => {
  expect(textWithout("Translate into Polish: “The office is closed.”", "Translate into Polish:")).toBe("The office is closed.");
  expect(textWithout("Correct the mistakes: ‘I don’t has a cat’", "Correct the mistakes:")).toBe("I don’t has a cat");
  expect(textWithout("Ala ma kota. Translate this", "Translate this")).toBe("Ala ma kota.");
  expect(textWithout("Compare: ‘A’ and ‘B’", "Compare:")).toBe("‘A’ and ‘B’");
});

test("an error after the start of the stream is in English too", async () => {
  const log = console.error;
  console.error = () => {};
  const app = createApp({ auth: HUB, model: { ok: true, model: silentModel(), spec: "x" }, rules, timeoutMs: 20, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: ENGLISH, body: JSON.stringify({ text: "Yes", last: null }) }));
  await Bun.sleep(40);
  expect(await response.text()).toContain("did not answer in time");
  console.error = log;
});

test("only the request and what separates it are cut off, never a dash or a minus of the text", () => {
  expect(textWithout("Przetłumacz: -5 stopni", "Przetłumacz:")).toBe("-5 stopni");
  expect(textWithout("Przetłumacz -5 stopni", "Przetłumacz")).toBe("-5 stopni");
  expect(textWithout("Popraw:\n- punkt pierwszy\n- punkt drugi", "Popraw:")).toBe("- punkt pierwszy\n- punkt drugi");
  expect(textWithout("Popraw\n- punkt pierwszy\n- punkt drugi", "Popraw")).toBe("- punkt pierwszy\n- punkt drugi");
  expect(textWithout("Popraw: — Dzien dobry — powiedzial.", "Popraw:")).toBe("— Dzien dobry — powiedzial.");
  expect(textWithout("Popraw – prosze przyjsc", "Popraw")).toBe("prosze przyjsc");
  expect(textWithout("Popraw : prosze przyjsc", "Popraw")).toBe("prosze przyjsc");
});

/** The card of a correction with two fixes, one of them blocked. */
const correction = async () => (await say([command({ action: "correct", instruction: "Popraw:" }), { language: "pl", segments: ["Tajny plan i jutro"], changes: [{ before: "pln", after: "plan", reason: "literówka" }], notes: "Sprawdź rok." }], "Popraw: Tajny pln i 2027")).card;

async function act(last: unknown, choice: unknown, { artifact, headers = LOCAL, text = "Zapisz" }: { artifact?: string; headers?: Record<string, string>; text?: string } = {}) {
  const app = createApp({ auth: HUB, model: { ok: false, reason: { pl: "Brak modelu", en: "No model" } }, rules, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers, body: JSON.stringify({ text, last, artifact, act: choice }) }));
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  for (const { data } of chunks.filter((c) => c.type === "data-step")) for (const [i, to] of data.path.slice(1).entries()) expect([data.path[i], to, linked.has(`${data.path[i]}|${to}`)]).toEqual([data.path[i], to, true]);
  const of = (type: string) => chunks.find((c) => c.type === type);
  return { card: of("data-text")?.data, artifact: of("data-artifact")?.data, text: of("text-delta")?.delta };
}

test("a choice of fixes is a new version of the same artifact, and it needs no model", async () => {
  const last = await correction();
  const done = await act(last, { of: last.source.id, left: [0] }, { artifact: "k1" });
  const back = await act(done.card, { of: done.card.source.id, left: [] }, { artifact: "k1", headers: { ...LOCAL, "Accept-Language": "en" } });
  expect(done.card).toMatchObject({ title: "Poprawiony tekst", result: "Tajny pln i 2027", notes: "Sprawdź rok.", warnings: [], changes: [{ before: "pln", left: true }, { before: "2027", blocked: expect.stringContaining("2027") }] });
  expect(done.artifact).toEqual({ kind: "text", key: "k1", name: "Poprawiony tekst: Tajny pln i 2027" });
  expect(done.text).toBe("Zapisane. Przyjęte poprawki: 0, zostaje Twoje: 1.");
  expect(back.card).toEqual(last);
  expect(back.text).toBe("Saved. Fixes taken: 1, kept as yours: 0.");
});

test("a choice that does not fit gives a sentence and no version", async () => {
  const last = await correction();
  for (const [card, choice] of [[last, { of: last.source.id, left: [1] }], [last, { of: "x", left: [0] }], [last, null], [last, { of: last.source.id, left: [0], text: "Mój tekst" }], [null, { of: last.source.id, left: [0] }], [{ result: "Stary tekst", changes: [] }, { of: last.source.id, left: [] }]]) {
    const done = await act(card, choice);
    expect([done.card, done.artifact]).toEqual([undefined, undefined]);
    expect(done.text).toContain("nic nie zapisałem");
  }
});

test("the chat writes the last text shorter or formally, and says when there is no new version", async () => {
  const last = { title: "x", result: "Chcę powiedzieć, że jutro o 10 jest wolne." };
  const written = (text: string) => ({ language: "pl", text, notes: "" });
  const shorter = await say([command({ action: "shorter", instruction: "napisz to krócej", previous: true }), written("Jutro o 10 wolne.")], "napisz to krócej", last, LOCAL, "k1");
  expect(shorter.card).toEqual({ title: "Krótsza wersja", result: "Jutro o 10 wolne.", changes: [], notes: "", warnings: [] });
  expect(shorter.artifact.key).toBe("k1");
  expect(shorter.prompts[1]).toContain("Chcę powiedzieć");
  const formal = await say([command({ action: "formal", instruction: "Napisz oficjalnie:" }), written("Jutro o 10 biuro jest nieczynne.")], "Napisz oficjalnie: Jutro o 10 wolne", last, LOCAL, "k1");
  expect([formal.card.title, formal.artifact.key]).toEqual(["Oficjalna wersja", undefined]);
  const lacking = await say([command({ action: "formal", previous: true }), written("Jutro biuro jest nieczynne.")], "make it formal", last, { ...LOCAL, "Accept-Language": "en" });
  expect(lacking.card).toMatchObject({ title: "Formal version", warnings: ["number “10”"] });
  for (const [style, answer, words] of [["shorter", last.result, "Nie umiem napisać tego krócej"], ["formal", last.result, "jest już oficjalny"], ["formal", `${last.result} Koszt: 50 zł.`, "liczba „50”"]] as const) {
    const done = await say([command({ action: style, previous: true }), written(answer)], "x", last);
    expect([done.card, done.artifact]).toEqual([undefined, undefined]);
    expect(done.text).toContain(words);
  }
  expect((await say([command({ action: "shorter", instruction: "Skróć" })], "Skróć")).text).toBe("Wklej tekst, który mam skrócić.");
});
