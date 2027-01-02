import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { inLanguage } from "language/server";
import { POST } from "@/app/api/agent/chat/route";
import { GET } from "@/app/api/agent/route";
import { POST as readNeedsRoute } from "@/app/api/needs/route";
import * as fake from "@/testing/fakeModel";
import { minimums, needs, PARTS, worth } from "@/testing/parts";
import { signedIn, signedOut } from "@/testing/people";
import { proposeBuild, VARIANTS, withoutClaims } from "./agent/build";
import { readCommand } from "./agent/command";
import { type ModelCall, resolveCall } from "./agent/model";
import type { ChatCards } from "./chat/cards";
import { zl } from "./rules";
import { languageOfText } from "./textLanguage";

beforeAll(() => { signedIn(); process.env.MODEL = "fake:demo"; });
afterAll(signedOut);

const POLISH = /[ąćęłńóśźż]/i;
const withoutZloty = (value: unknown) => JSON.stringify(value).replaceAll("zł", "");
const request = (language: string, body: unknown) => new Request("http://127.0.0.1/api", { method: "POST", headers: { "content-type": "application/json", "accept-language": language }, body: JSON.stringify(body) });

async function chat(language: "pl" | "en", text: string, last: ChatCards | null = null, selected?: string) {
  const chunks = (await (await POST(request(language, { text, last, selected }))).text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return { steps: of("data-step").map((c) => c.data), status: of("data-status").map((c) => c.data.text), data: of("data-pcBuilds").at(-1)?.data as ChatCards, text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error").map((c) => c.errorText) };
}

test("a whole chat in English has no Polish in its cards, steps, statuses and texts", async () => {
  const first = await chat("en", "I want a quiet computer for games in 1440p");
  expect(first.text).toBe("How much can you spend?");
  const built = await chat("en", "up to 20,000 zł", first.data);
  expect(built.data.needs).toMatchObject({ use: "gaming", resolution: "1440p", quiet: true, budget: 20_000 });
  expect(built.data.cards.map((c) => c.name)).toEqual(["Most power for the budget", "Quiet with room to grow"]);
  expect(built.data.summary).toBe("games · up to 20,000 zł · 1440p · quiet");
  const changed = await chat("en", "Make it cheaper, 15000 PLN", built.data, "Quiet with room to grow");
  expect(changed.data.needs.budget).toBe(15_000);
  expect(changed.data.proposals![0]).toEqual(built.data.proposals![0]!);
  const asked = await chat("en", "Which card is inside?", changed.data);
  expect(asked.text).toBe("A test answer, without a model.");
  const short = await chat("en", "A new computer for games, 2000 zł", changed.data);
  expect(short.text).toContain("The budget is too small");
  for (const { data, ...said } of [first, built, changed, asked, short]) expect(withoutZloty([said, data?.cards, data?.summary])).not.toMatch(POLISH);
});

test("a build made in one language is found after a switch to the other", async () => {
  const { data } = await chat("pl", "Komputer do gier w 1440p do 20000 zł");
  const picked = await chat("en", "I'll take Quiet with room to grow", data);
  expect(picked.text).toStartWith("Chosen: **Quiet with room to grow**");
  expect([picked.data.chosen, picked.data.proposals]).toEqual(["Quiet with room to grow", data.proposals]);
  for (const [language, last, selected] of [["en", data, "Cichy i z zapasem"], ["pl", picked.data, "Quiet with room to grow"], ["pl", picked.data, undefined]] as const) {
    const changed = await chat(language, "15000 zł", last, selected);
    expect(changed.data.proposals![0]).toEqual(data.proposals![0]!);
    expect(changed.data.proposals![1]!.name).toBe("Cichy i z zapasem");
    expect(changed.data.chosen).toBe(changed.data.cards[1]!.name);
  }
});

test("the model writes in the language of the message, and the rest follows the choice", async () => {
  const english = await chat("pl", "I want a computer for games, up to 20000 zł");
  expect(english.data.proposals![0]!.summary).toStartWith("A test answer");
  expect([english.data.cards[0]!.name, english.data.cards[0]!.lines[0]!.kind]).toEqual(["Najwięcej mocy w budżecie", "Procesor"]);
  expect(english.text).toStartWith("Done. **Najwięcej mocy w budżecie**");
  const polish = await chat("en", "Komputer do gier, do 20000 zł");
  expect(polish.text).toStartWith("Gotowe. **Most power for the budget**");
  expect(polish.data.proposals![0]!.summary).toStartWith("Odpowiedź testowa");
  expect(polish.data.cards[0]!.lines[0]!.kind).toBe("Processor");
});

test("the language of a message is read from its words, and stays open when nothing tells", () => {
  for (const text of ["Zrób to ciszej", "Zrob to ciszej", "do 20000 zł", "gierki na monitorze full hd, max 9 tys", "Biorę ten tańszy", "PC do gier w 4K", "do biura", "cos do grafiki", "do nauki i internetu", "PC do pracy, 5000", "cos lepszego do montazu", "wiecej RAM", "tanszy"]) expect([text, languageOfText(text)]).toEqual([text, "pl"]);
  for (const text of ["Make it quieter", "up to 20000 zł", "I’ll take the cheaper one", "Do you have a stronger card?", "I have an 850 W power supply", "Gaming computer for 1440p"]) expect([text, languageOfText(text)]).toEqual([text, "en"]);
  expect(languageOfText("RTX 5070, 9000 zł")).toBeUndefined();
});

test("small words, units and names from the screen do not turn an English message into a Polish one", () => {
  for (const text of ["Do not go over 15000 zł", "Do they fit?", "Do I get Wi-Fi?", "I'll take Najwięcej mocy w budżecie", "I want Cichy i z zapasem", "Is 850 W enough for this card?"]) expect([text, languageOfText(text)]).toEqual([text, "en"]);
  for (const text of ["do 9000 zł", "Komputer do gier", "Biorę Most power for the budget", "Zestaw w budżecie", "Czy da się ciszej?"]) expect([text, languageOfText(text)]).toEqual([text, "pl"]);
});

test("a reply about a small budget writes amounts as the card does, and not knowing is said in the language of the message", async () => {
  const short = await chat("en", "Komputer do gier, do 2000 zł");
  expect(short.text).toStartWith("Budżet jest za mały.");
  expect(short.text.match(/\d[\d ,.]* zł/g)).toHaveLength(2);
  expect(short.text).not.toMatch(/\d \d{3} zł/);
  const built = await chat("pl", "Komputer do gier do 20000 zł");
  const agent = spyOn(fake, "fakeCall").mockImplementation((async () => ({ action: "question", budget: null, budgetChange: null, build: null, answer: "You get 144 frames." })) as never);
  try {
    expect((await chat("pl", "How many frames do I get?", built.data)).text).toStartWith("I do not have this information");
  } finally { agent.mockRestore(); }
});

test("a comma groups thousands only in English", async () => {
  const ask = async (shown: string, text: string, answer: string) => (await readCommand((async () => ({ action: "question", budget: null, budgetChange: null, build: null, answer })) as unknown as ModelCall, { shown, builds: [], budget: null }, text)).answer;
  expect(await ask("Zużycie: 0,553 kW", "ile bierze prądu?", "Zestaw bierze 553 kW.")).toBeNull();
  expect(await ask("Zużycie: 0,553 kW", "ile bierze prądu?", "Zestaw bierze 0,553 kW.")).toBe("Zestaw bierze 0,553 kW.");
  expect(await ask("Karta: 2 899 zł", "How much is the card?", "The card is 2,899 zł.")).toBe("The card is 2,899 zł.");
});

test("a correction goes to the model in the language in which it has to write", async () => {
  const seen: { system: string; prompt: string }[] = [];
  const bad = { cpu: "cpu", motherboard: "board-small", ram: "ram", gpu: "gpu", storage: "disk-sata", psu: "psu", case: "case", cooler: "cooler" };
  const call: ModelCall = async ({ system, prompt, schema }) => { seen.push({ system, prompt }); return schema.parse({ parts: bad, reasons: Object.fromEntries(Object.keys(bad).map((k) => [k, "x"])), summary: "x" }); };
  await proposeBuild(call, { catalog: PARTS, needs: needs(), fixed: {}, skill: { id: "gaming", title: "", guidance: "", minimums, worth }, variant: VARIANTS[0], language: "en" });
  expect(seen[1]!.prompt).toContain("Disk connector (Motherboard, Disk)");
  expect(seen[0]!.system).toContain("simple English");
  expect(seen[0]!.system).not.toContain("Polish");
});

test("English sentences that claim a fit or a price are cut, the rest stays", () => {
  expect(withoutClaims("Quiet and strong. It fits in the case. The board is compatible. It costs 900 PLN. It costs 900 zlotys. Works with the board. Matches the socket.")).toBe("Quiet and strong.");
  expect(withoutClaims("Less memory, to fit the budget. Strong in games.")).toBe("Less memory, to fit the budget. Strong in games.");
});

test("numbers are the same in both ways of writing them", async () => {
  expect(inLanguage("en", () => zl(1234.5))).toBe("1,234.5 zł");
  const ask = (shown: string, answer: string) => inLanguage("en", async () => (await readCommand((async () => ({ action: "question", budget: null, budgetChange: null, build: null, answer })) as never, { shown, builds: [], budget: null }, "x")).answer);
  expect(await ask("Card: 1,234.50 zł", "Karta kosztuje 1 234,50 zł.")).toBe("Karta kosztuje 1 234,50 zł.");
  expect(await ask("Card: 1,234.50 zł", "You get 144 frames.")).toBeNull();
});

test("errors, model messages and the description of the agent follow the choice", async () => {
  expect(await (await readNeedsRoute(request("en", { text: "x" }))).json()).toEqual({ error: "Invalid data." });
  expect(await (await readNeedsRoute(request("pl", { text: "x" }))).json()).toEqual({ error: "Nieprawidłowe dane." });
  expect(() => inLanguage("en", () => resolveCall("google:some-model", {}))).toThrow("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const about = await (await GET(request("en", undefined))).json();
  expect(about.name).toBe("Building a computer");
  expect(JSON.stringify(about).replaceAll("złoty", "")).not.toMatch(POLISH);
});

test("an error inside a stream is in the language of the person", async () => {
  const plain = fake.fakeCall;
  const refused = Promise.withResolvers<void>();
  const agent = spyOn(fake, "fakeCall").mockImplementation((async (request: Parameters<typeof plain>[0]) => { await refused.promise; return plain(request); }) as never);
  try {
    const chats = [1, 2, 3].map(() => chat("en", "I want a computer for games, up to 20000 zł"));
    void Promise.race(chats).then(() => refused.resolve());
    expect((await Promise.all(chats)).flatMap((c) => c.errors)).toEqual(Array(2).fill("The agent is already working. Wait until it is done."));
  } finally { agent.mockRestore(); }
});
