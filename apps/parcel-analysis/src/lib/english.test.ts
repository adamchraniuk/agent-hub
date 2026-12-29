import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { inLanguage } from "language/server";
import { extractText, getDocumentProxy } from "unpdf";
import { POST } from "@/app/api/agent/chat/route";
import { GET as dxf } from "@/app/api/export/dxf/route";
import { GET as pdf } from "@/app/api/export/pdf/route";
import { GET as find } from "@/app/api/find/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { PUT as project } from "@/app/api/project/route";
import { GET as state } from "@/app/api/state/route";
import { squareCard, zoning } from "@/testing/cards";
import * as fake from "@/testing/fakeModel";
import { asOla, OLA, signedInAs, signedOut } from "@/testing/people";
import { fromButton, readCommand, wantsReplaced } from "./agent/command";
import { describeTask } from "./agent/layout";
import { ProviderFailure } from "./agent/model";
import { buildCard } from "./card";
import { DEMO_PARCELS, fixtureName } from "./demo";
import { englishPlot, locateTyped } from "./locate";
import { named, variantName } from "./names";
import { TEAM } from "./project";
import { checkLayout } from "./rules/check";
import * as service from "./server/service";
import { emptyStore } from "@/testing/store";
import { loadSkills } from "./skills";
import { findPictures } from "./sources/pictures";
import { languageOfText } from "./textLanguage";
import type { LayoutElement, ParcelSources } from "./types";

const { loadProject, patchProject } = asOla(service);
const holder = globalThis as { parcelStore?: unknown };
const before = process.env.MODEL;
const real = globalThis.fetch;
beforeAll(() => { signedInAs(OLA); process.env.MODEL = "fake:demo"; });
beforeEach(async () => { holder.parcelStore = await emptyStore(); });
afterAll(() => {
  globalThis.fetch = real;
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL;
  else process.env.MODEL = before;
});

const ID = "206101_1.0002.506/19";
const POLISH = /[ąćęłńóśźż]/i;
const EN = { "Content-Type": "application/json", "accept-language": "en" };
const get = (route: (r: Request) => Promise<Response>, query: string, headers: Record<string, string> = EN) => route(new Request(`http://localhost/x?${query}`, { headers }));
const send = (route: (r: Request) => Promise<Response>, body: unknown, screen = "en") => route(new Request("http://localhost/x", { method: "POST", headers: { ...EN, "accept-language": screen }, body: JSON.stringify(body) }));
async function chat(text: string, last: object | null = { parcelId: ID }, screen = "en") {
  const chunks = (await (await send(POST, { text, last }, screen)).text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return {
    text: of("text-delta").map((c) => c.delta).join(" "), card: of("data-parcel").at(-1)?.data, map: of("data-map").at(-1)?.data, choices: of("data-choices").at(-1)?.data,
    errors: of("error").map((c) => c.errorText), around: [...of("data-step"), ...of("data-status")].flatMap((c) => [c.data.title, c.data.detail, c.data.text]).filter(Boolean).join("\n"),
  };
}
/** The registers know one address in Szczecin and one plot in the precinct Pogodno 5. */
function registers() {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const words = decodeURIComponent(String(url).replaceAll("+", " "));
    asked.push(words);
    const plot = (id: string, region: string) => `${id}|${region}|Szczecin (miasto)|SRID=4326;POLYGON((23 53,23.1 53,23.1 53.1,23 53))`;
    if (words.includes("GetParcelByXY")) return new Response(`0\n${plot(ID, "Bojary")}`);
    if (words.includes("Pogodno 5 12")) return new Response(`1\n${plot(ID, "Pogodno 5")}`);
    if (!words.includes("/uug/")) return new Response("-1 brak wyników");
    return new Response(JSON.stringify(/address=Szczecin, Jagiellońska 1$/.test(words) ? { type: "address", results: { 1: { city: "Szczecin", street: "Jagiellońska", number: "1", teryt: "206101", x: "777602", y: "593409" } } } : { type: "address", results: null }));
  }) as never;
  return asked;
}

describe("the chat", () => {
  test("speaks English from the first message to a changed layout, and the project keeps the names of the variants", async () => {
    const asked = await chat("Show my plot", null);
    expect(asked.text).toContain("Give an address");
    const made = await chat("Lay out a detached house with a terrace on the plot");
    expect(made.text).toContain("**More building**, **More green space**");
    expect(made.text).toContain("without your check");
    const { variants } = await loadProject(ID);
    expect(variants.map((v) => v.layout.name)).toEqual(["Więcej zabudowy", "Więcej zieleni"]);
    expect(variants[0]!.layout.elements.map((e) => e.label)).toContain("House");
    const changed = await chat("Make the terrace smaller in the second variant");
    expect(changed.text).toMatch(/variant “More green space”/);
    const moved = await chat("Move the driveway to the other side");
    expect(moved.text).toMatch(/variant “More building”/);
    const answered = await chat("How wide is the plot?");
    expect(answered.text).toBe("A test answer, without a model.");
    for (const answer of [asked, made, changed, moved, answered]) expect([answer.text, answer.around].filter((t) => POLISH.test(t))).toEqual([]);
    expect(made.around).toContain("Code checks the layout");
  });

  test("its buttons and errors are English too, and layouts changed by hand stay until the person says otherwise", async () => {
    const read = await chat("Read the plan");
    expect(read.choices).toEqual([{ label: "Lay out variants", send: "Lay out variants" }]);
    await chat(read.choices[0].send);
    await patchProject(ID, { variants: (await loadProject(ID)).variants.map((v) => ({ ...v, edited: true })) });
    const kept = structuredClone((await loadProject(ID)).variants);
    const asked = await chat("Design a house without a garage");
    expect(asked.text).toContain("changes that you made by hand");
    expect((await loadProject(ID)).variants).toEqual(kept);
    expect((await chat(asked.choices[0].send)).text).toStartWith("Variants ready");
    expect((await chat("How big?", { parcelId: "../x" })).errors[0]).toStartWith("The plot was not found. Give the full id");
  });

  test("the examples of the hub find a plot by an address and by a precinct", async () => {
    registers();
    try {
      const byAddress = await chat("Find the plot: Szczecin, Jagiellońska 1", null);
      expect(byAddress.text).toStartWith(`Szczecin, Jagiellońska 1: this is plot ${ID}, precinct Bojary, Szczecin. 1,226 m², perimeter 155.`);
      expect((await chat("Plot 12, district Pogodno 5", null)).text).toStartWith(`plot 12, precinct Pogodno 5, Szczecin: this is plot ${ID}`);
    } finally { globalThis.fetch = real; }
  });
});

describe("a message in another language than the screen", () => {
  const ENGLISH = /\b(?:the|plot|precinct|variants?|building|perimeter|write|with|this)\b/i;
  /** Names of variants, tabs and buttons stay as the screen shows them. */
  const own = (text: string) => text.replace(/\*\*[^*]+\*\*|“[^”]+”|„[^”]+”/g, "");
  const polishIn = (text: string) => POLISH.test(own(text).replaceAll("Szczecin", "").replaceAll("Jagiellońska", ""));

  test("an English message on a Polish screen gets a wholly English reply, and Polish steps, buttons and labels of places", async () => {
    registers();
    try {
      const nowhere = await chat("Show me my plot", null, "pl");
      expect(nowhere.text).toStartWith("Which plot do you mean? Give an address");
      const found = await chat("Find the plot: Szczecin, Jagiellońska 1", null, "pl");
      expect(found.text).toStartWith(`Szczecin, Jagiellońska 1: this is plot ${ID}, precinct Bojary, Szczecin. 1,226 m², perimeter 155.`);
      const missing = await chat("Find the plot in Białystok, Lipowa 999", null, "pl");
      expect(missing.text).toContain("The address register does not have");
      const made = await chat("Lay out a detached house with a terrace on the plot", undefined, "pl");
      expect(made.text).toContain("Variants ready: **Więcej zabudowy**, **Więcej zieleni**");
      expect(made.text).toContain("without your check");
      const changed = await chat("Make the terrace smaller in the second variant", undefined, "pl");
      expect(changed.text).toMatch(/variant “Więcej zieleni”.*The building stands/);
      const answered = await chat("How wide is the plot?", undefined, "pl");
      expect(answered.text).toBe("A test answer, without a model.");
      const read = await chat("Please read the plan again", undefined, "pl");
      for (const { text } of [nowhere, found, missing, made, changed, answered, read]) expect([text, polishIn(text)]).toEqual([text, false]);
      for (const { around } of [nowhere, found, missing, made, changed, answered]) expect([around, ENGLISH.test(around)]).toEqual([around, false]);
      await patchProject(ID, { variants: (await loadProject(ID)).variants.map((v) => ({ ...v, edited: true })) });
      const asked = await chat("Design a house without a garage", undefined, "pl");
      expect(asked.text).toContain("changes that you made by hand");
      expect(asked.choices[0].label).toBe("Ułóż od nowa i zastąp obecne");
      expect((await chat("How big is it?", { parcelId: "../x" }, "pl")).errors[0]).toContain("Podaj pełny identyfikator");
    } finally { globalThis.fetch = real; }
  });

  test("a Polish message on an English screen gets a wholly Polish reply", async () => {
    const made = await chat("Ułóż dom z tarasem na działce");
    expect(made.text).toStartWith("Gotowe warianty: **More building**, **More green space**.");
    const changed = await chat("Zmniejsz taras w drugim wariancie");
    expect(changed.text).toMatch(/wariant „More green space”.*Budynek stoi/);
    for (const { text, around } of [made, changed]) expect([text, ENGLISH.test(own(text)), around, polishIn(around)]).toEqual([text, false, around, false]);
  });

  test("a variant that was not made is named in the reply, and its reason stands in a step", async () => {
    await chat("Read the plan");
    const plain = fake.fakeCall;
    let failed = false;
    const agent = spyOn(fake, "fakeCall").mockImplementation((async (request: Parameters<typeof plain>[0]) => {
      if (failed || !request.prompt.includes("Variant: ")) return plain(request);
      failed = true;
      throw new ProviderFailure("Dostawca nie odpowiada");
    }) as typeof plain);
    try {
      const made = await chat("Lay out a detached house on the plot", undefined, "pl");
      expect(made.text).toContain("Variants ready: **Więcej zieleni**.");
      expect(made.text).toEndWith("The variant “Więcej zabudowy” was not made.");
      expect(polishIn(made.text)).toBe(false);
      expect(made.around).toContain("Nie powstał wariant „Więcej zabudowy”: Dostawca nie odpowiada");
    } finally { agent.mockRestore(); }
  });

  test("a reason saved in the other language is not quoted in the reply", async () => {
    await chat("Read the plan");
    const zoned = (await loadProject(ID)).zoning!;
    await patchProject(ID, { zoning: { ...zoned, origin: "general-plan", confirmed: false, unread: "Nie udało się odczytać uchwały: dokument to skan bez tekstu" } });
    const made = await chat("Lay out a detached house on the plot", undefined, "pl");
    expect(made.text).toContain("The resolution could not be read.");
    expect(polishIn(made.text)).toBe(false);
  });

  test("names of places do not decide the language of a message, and an address alone leaves it to the screen", () => {
    const read = (texts: string[]) => texts.map((t) => [t, languageOfText(t)]);
    const all = (texts: string[], language?: string) => expect(read(texts)).toEqual(texts.map((t) => [t, language]) as never);
    all(["Find the plot: Szczecin, Jagiellońska 1", "Plot 12, district Pogodno 5", "a house in Łódź, Święty Józef 3", "Add a tree", "How big?", "I’d like a garden", `Show plot ${ID}`, "Lay out variants", "Read the plan"], "en");
    all(["Ułóż dom", "działka 12, obręb Pogodno 5", "Dodaj drzewo", "Czy da się przesunąć podjazd?", "Chce ogrod", "Taras jest za mały", `Pokaż działkę ${ID}`, "Ułóż warianty", "Odczytaj plan"], "pl");
    all([ID, "Jagiellońska 1, Szczecin", "ul. Ogrodowa 5, Łódź", "53.1325, 23.1688", "3 Maja 5"], undefined);
  });
});

test("a plot is found in the search box by English words around the Polish names", async () => {
  registers();
  try {
    for (const text of ["Find the plot: Szczecin, Jagiellońska 1", "Show me the plot at Jagiellońska 1 in Szczecin", "1 Jagiellońska Street, Szczecin", "Jagiellońska St. 1, Szczecin", "Plot 12, district Pogodno 5", "precinct Pogodno 5, plot no. 12"])
      expect([text, (await locateTyped(text)).places.map((p) => p.id)]).toEqual([text, [ID]]);
    expect(await (await get(find, "q=ab")).json()).toEqual({ error: "Give an address, coordinates or a plot number." });
  } finally { globalThis.fetch = real; }
  expect(englishPlot("Plot 506/19, precinct 2, Białystok")).toEqual({ city: "Białystok", precinct: "2", plot: "506/19" });
  expect(["Szczecin, Lipowa 5", "Krzewica 134", "działka 12, obręb Pogodno 5", "3 Maja 5, Szczecin"].map(englishPlot)).toEqual([null, null, null, null]);
});

test("a Polish address is asked about in the same words as before", async () => {
  const asked = registers();
  try { await locateTyped("ul. 3 Maja 5, Szczecin"); } finally { globalThis.fetch = real; }
  expect(asked.some((a) => a.endsWith("address=Szczecin, 3 Maja 5"))).toBe(true);
});

test("a street that begins with a number or with St. keeps its name", async () => {
  for (const [typed, address] of [["3 Maja Street 5, Rzeszów", "Rzeszów, 3 Maja 5"], ["5 3 Maja Street, Rzeszów", "Rzeszów, 3 Maja 5"], ["ul. St. Wyspiańskiego 5, Rzeszów", "Rzeszów, St. Wyspiańskiego 5"], ["Rzeszów, St. Wyspiańskiego 5", "Rzeszów, St. Wyspiańskiego 5"], ["1 Jagiellońska St., Szczecin", "Szczecin, Jagiellońska 1"]] as const) {
    const asked = registers();
    try { await locateTyped(typed); } finally { globalThis.fetch = real; }
    expect([typed, asked.some((a) => a.endsWith(`address=${address}`))]).toEqual([typed, true]);
  }
});

test("a long text of the person among the names does not stop the server", () => {
  const started = performance.now();
  for (const text of [", ".repeat(100), `Sprawdź: ${"a, ".repeat(70)}`, "Sprawdź: ".repeat(22)]) inLanguage("en", () => named(text));
  expect(performance.now() - started).toBeLessThan(50);
});

test("buttons and the words that replace layouts are read in both languages, whatever the choice", () => {
  expect([`Show plot ${ID}`, "Read the plan", "Lay out variants.", "Lay out from scratch", "Lay out from scratch: a house", "Add a tree"].map((t) => fromButton(t, ID))).toEqual(["show", "zoning", "layout", "layout", "layout", null]);
  for (const text of ["Start over", "I want to start over", "Lay it out from scratch", "Replace them with a garden", "Lay out from scratch: a house without a garage", "Ułóż od nowa", "Zastąp obecne warianty", "Nie podoba mi się, ułóż od nowa", "To nie to. Zacznij od zera", "Nie ma garażu, więc zaprojektuj od nowa", "I don't like it, start over", "It is not what I want, so start again", "Start over with a house without a garage", "Od nowa, nie podoba mi się", "Don't replace the tree, start over"]) expect([text, wantsReplaced(text)]).toEqual([text, true]);
  for (const text of ["Design a garden", "Do not replace my changes", "Don't start over, design a garden", "A new variant without replacing mine", "Add a garage, no need to start over", "Keep my edits instead of starting from scratch", "Move the house rather than start over", "Nie układaj od nowa, dodaj tylko garaż", "Dodaj garaż, ale nie zastępuj moich zmian", "Nie chcę żebyś teraz układał wszystko od nowa", "Nie chcę, żebyś układał to od nowa", "Od nowa? Nie, dodaj tylko garaż", "Od nowa nie, dodaj garaż", "I don't want you to lay the whole plot out from scratch", "I would not like the whole thing to start over", "Start over? No, just add a garage", "Nie rób tego from scratch", "Don't układaj od nowa"]) expect([text, wantsReplaced(text)]).toEqual([text, false]);
});

test("an answer may group thousands in the English way, but not invent a figure", async () => {
  const read = (answer: string) => inLanguage("en", () => readCommand((async () => ({ value: { action: "question", skill: null, variant: null, answer }, usage: { input: 0, output: 0 } })) as never, { shown: "1 165 m², 62.50 m", variants: [], skills: [] }, "how big?"));
  expect((await read("The plot has 1,165 m² and 62.5 m.")).answer).toStartWith("The plot has");
  expect((await read("The plot has 1,265 m².")).answer).toStartWith("I do not have this");
});

test("the model is told the language of the screen, for a person who wrote nothing", async () => {
  const skill = (await loadSkills())[0]!;
  const task = () => describeTask(squareCard(), zoning(), skill, { buildingType: "", minArea: null, wishes: "" }, { access: null }, skill.variants[0]!);
  expect(task()).toEndWith("Language of the screen: Polish");
  expect(inLanguage("en", task)).toEndWith("Language of the screen: English");
});

describe("names that are kept in projects", () => {
  test("every rule and gap has an English name, also as the subject of a task", async () => {
    const titles = new Set<string>();
    for (const file of ["card.ts", "rules/check.ts", "rules/garden.ts"]) {
      const code = await Bun.file(`src/lib/${file}`).text();
      for (const pattern of [/gap\("[^"]+", "([^"]+)"/g, /add\("[^"]+", "[^"]+", [^"]*?"?[^",]+"?(?:\([^)]*\))?, "([^"]+)"/g, /report\("([^"]+)"/g, /one\("\w+", "\w+", "([^"]+)"/g, /^ {2}\w+: "([^"]+)",$/gm]) for (const [, title] of code.matchAll(pattern)) titles.add(title!);
    }
    expect(titles.size).toBeGreaterThan(50);
    inLanguage("en", () => {
      for (const title of titles) expect([title, named(title) !== title, named(`Sprawdź: ${title}`)]).toEqual([title, true, `Check: ${named(title)}`]);
      for (const person of TEAM) expect(named(person)).not.toBe(person);
      expect(named("§ 11 ust. 1, Ściana min. 3 m od granicy")).toBe("§ 11 ust. 1, Wall at least 3 m from the boundary");
      expect(named("plan ogólny, strefa 12SJ, Wysokość budynku")).toBe("general plan, zone 12SJ, Building height");
      expect(named("standard firmy, Odległość: taras – budynek")).toBe("company standard, Distance: terrace – building");
      expect(named("My own words")).toBe("My own words");
    });
    expect(named("Wysokość budynku")).toBe("Wysokość budynku");
  });

  test("the card and the check of every demo plot are English, and the names in the data are the same in both languages", async () => {
    const skills = await loadSkills();
    for (const { id, skill } of DEMO_PARCELS) {
      const sources = (await Bun.file(`fixtures/parcels/${fixtureName(id)}.json`).json()) as ParcelSources;
      const [elements] = (await Bun.file(`fixtures/layouts/${fixtureName(id)}.json`).json()) as LayoutElement[][];
      const plain = elements!.map((e) => ({ ...e, label: e.id }));
      const look = () => {
        const card = buildCard(sources, true);
        const { results } = checkLayout(card, zoning(), skills.find((s) => s.id === skill)!.rules, { access: null }, { name: "", priority: "", rationale: "", elements: plain }, { buildingType: "", minArea: 100, wishes: "" });
        return { kept: [...card.gaps.map((g) => g.title), ...results.map((r) => `${r.source}, ${r.title}`)], shown: [...card.gaps.flatMap((g) => [named(g.title), g.detail]), ...results.flatMap((r) => [named(r.source), named(r.title), r.detail])] };
      };
      const english = inLanguage("en", look);
      expect(english.kept).toEqual(look().kept);
      expect(english.shown.filter((t) => POLISH.test(t.replaceAll("Białystok", "")))).toEqual([]);
    }
  });

  test("a variant is shown by its English name, and an unknown one as it is", async () => {
    const skills = await loadSkills();
    expect(inLanguage("en", () => ["Naturalny ogród", "Więcej zieleni", "Inny"].map((n) => variantName(n, skills)))).toEqual(["Natural garden", "More green space", "Inny"]);
    expect(variantName("Więcej zieleni", skills)).toBe("Więcej zieleni");
  });
});

test("the API, the PDF and the DXF follow the choice at the time of the request", async () => {
  const shown = await (await get(state, "")).json();
  expect(shown.parcels[0].title).toBe("Wide, by a street");
  expect(shown.team).toEqual([...TEAM]);
  const refused = await send(project, { id: ID, patch: { decision: { verdict: "hold", reason: "", person: "", at: "" } } });
  expect([refused.status, await refused.json()]).toEqual([400, { error: "Give a reason for the decision." }]);

  await chat("Read the plan");
  await patchProject(ID, ({ zoning }) => ({ zoning: { ...zoning!, confirmed: true }, assumptions: { access: null } }));
  expect((await send(layouts, { id: ID })).status).toBe(200);
  const query = `id=${encodeURIComponent(ID)}&variant=1`;
  const text = async (headers?: Record<string, string>) => (await extractText(await getDocumentProxy(new Uint8Array(await (await get(pdf, query, headers)).arrayBuffer())), { mergePages: true })).text;
  const english = await text();
  for (const words of [`Plot ${ID}`, "More green space", "Meets the checked rules", "This is not a survey"]) expect(english).toContain(words);
  expect(english).not.toMatch(/Działka|Układ|Źródła/);
  const polish = await text({ cookie: "agent-hub.language=pl", "accept-language": "en" });
  expect(polish).toContain(`Działka ${ID}`);
  expect(polish).toContain("Więcej zieleni");
  const drawing = await (await get(dxf, query)).text();
  expect(drawing).toContain("This is not a survey");
  expect(drawing).not.toContain("To nie jest pomiar");
});

test("an English plant name is not looked up as a title in the Polish Wikipedia", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => { asked.push(new URL(url).hostname); return Response.json({ query: {} }); }) as never;
  try { await findPictures(["Sage"], new Map([["Sage", { latin: "Salvia officinalis", variety: null, english: true }]]), async () => {}); } finally { globalThis.fetch = real; }
  expect(asked).toEqual(["en.wikipedia.org"]);
});
