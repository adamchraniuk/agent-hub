import { problems } from "agent-graph";
import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { POST } from "@/app/api/agent/chat/route";
import { fromButton, readCommand, wantsReplaced } from "../agent/command";
import { checkedByUser } from "../agent/zoning";
import { GRAPH } from "../flow/graph";
import * as fake from "@/testing/fakeModel";
import { asOla, OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyProject } from "../project";
import * as service from "../server/service";
import type { ProjectStore } from "../server/store";
import { emptyStore } from "@/testing/store";

const { loadProject, patchProject } = asOla(service);
const { fakeCall } = fake;
const holder = globalThis as { parcelStore?: unknown; parcelGate?: unknown };
const before = process.env.MODEL;
beforeAll(() => { signedInAs(OLA); process.env.MODEL = "fake:demo"; });
beforeEach(async () => { holder.parcelStore = await emptyStore(); });
afterAll(() => {
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL;
  else process.env.MODEL = before;
});

const ID = "326201_1.4119.16/9";
const linked = new Set(GRAPH.edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));
async function say(text: string, selected?: number, last: object | null = { parcelId: ID }, artifact?: string, open?: string) {
  const response = await POST(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, last, selected, artifact, open }) }));
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  const steps = of("data-step").map((c) => c.data as { title: string; path: string[] });
  for (const s of steps) for (const [i, to] of s.path.slice(1).entries()) expect([s.title, s.path[i], to, linked.has(`${s.path[i]}|${to}`)]).toEqual([s.title, s.path[i], to, true]);
  return { status: response.status, steps: steps.map((s) => s.title), card: of("data-parcel").at(-1)?.data, map: of("data-map").at(-1)?.data, choices: of("data-choices").at(-1)?.data, artifacts: of("data-artifact").map((c) => c.data), text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error").map((c) => c.errorText) };
}
const confirm = () => patchProject(ID, ({ zoning }) => ({ zoning: { ...zoning!, values: { ...zoning!.values, parkingPerDwelling: 1 }, confirmed: true } }));

test("from the first message to a changed layout without a question, and the plan stays marked as not checked by a person", async () => {
  const asked = await say("Pokaż moją działkę", 0, null);
  expect(asked.map).toEqual({ label: "", at: null, zoom: 6 });
  expect(asked.text).toContain("Podaj adres");
  const shown = await say(`Pokaż działkę ${ID}`, 0, null);
  expect(shown.steps).toEqual(["Karta działki"]);
  expect(shown.card).toMatchObject({ parcelId: ID, variants: 0, zoningRead: false });
  const wish = await say("Chcę dom wolnostojący z tarasem");
  expect(wish.card).toMatchObject({ zoningRead: true, zoningConfirmed: true, variants: 2 });
  expect(wish.choices).toBeUndefined();
  expect(wish.text).toContain("przyjąłem sam");
  expect(wish.steps).toContain("Kod sprawdza układ");
  expect((await loadProject(ID)).zoning).toMatchObject({ confirmed: true, acceptedBy: "agent" });
  expect(checkedByUser((await loadProject(ID)).zoning)).toBe(false);
  expect((await loadProject(ID)).brief.wishes).toBe("Chcę dom wolnostojący z tarasem");
  const kept = structuredClone((await loadProject(ID)).variants);
  const changed = await say("Zmniejsz taras w drugim wariancie", 0);
  expect(changed.text).toStartWith(`Zmieniłem wariant „${kept[1]!.layout.name}”`);
  expect((await loadProject(ID)).variants[0]).toEqual(kept[0]!);
  const afterChange = structuredClone((await loadProject(ID)).variants[1]!.layout.elements);
  expect((await say("Zmniejsz taras w drugim wariancie", 0)).text).toStartWith(Bun.deepEquals((await loadProject(ID)).variants[1]!.layout.elements, afterChange) ? "Rysunek wariantu" : "Zmieniłem wariant");
  expect((await say("Ile ma działka?")).text).toBe("Odpowiedź testowa, bez modelu.");
});

test("a plot is an artifact when the answer changed its project, also before an error, and not when it only talks", async () => {
  const plot = { kind: "parcel", key: ID, name: `Działka ${ID}` };
  expect((await say("Pokaż moją działkę", 0, null)).artifacts).toEqual([]);
  expect((await say(`Pokaż działkę ${ID}`, 0, null)).artifacts).toEqual([]);
  expect((await say("Chcę dom wolnostojący z tarasem")).artifacts).toEqual([plot]);
  const asked = await say("Ile ma działka?", 0, { parcelId: ID }, ID);
  expect([asked.status, asked.text, asked.artifacts]).toEqual([200, "Odpowiedź testowa, bez modelu.", []]);

  await patchProject(ID, { variants: [] });
  const broken = spyOn(service, "generateLayouts").mockRejectedValueOnce(new service.LayoutRefused("Układ się nie udał."));
  try {
    const wish = await say("Zaprojektuj dom z garażem");
    expect([wish.errors, wish.artifacts]).toEqual([["Układ się nie udał."], [plot]]);
  } finally {
    broken.mockRestore();
  }
});

test("a change that leaves the drawing as it was is not a change of the artifact", async () => {
  await say("Chcę dom wolnostojący z tarasem");
  let answer = await say("Zmniejsz taras w drugim wariancie");
  for (let i = 0; i < 3 && answer.text.startsWith("Zmieniłem"); i++) {
    expect(answer.artifacts).toHaveLength(1);
    answer = await say("Zmniejsz taras w drugim wariancie");
  }
  expect([answer.text.startsWith("Rysunek wariantu"), answer.artifacts]).toEqual([true, []]);
});

test("layouts changed by hand are replaced only on the user's clear words, others at once", async () => {
  await say("Odczytaj plan");
  await confirm();
  await say("Ułóż warianty");
  expect(checkedByUser((await loadProject(ID)).zoning)).toBe(true);
  expect((await say("Ułóż warianty")).text).toMatch(/^Gotowe warianty(?!.*przyjąłem)/);
  await patchProject(ID, { variants: (await loadProject(ID)).variants.map((v, i) => ({ ...v, edited: i === 0 })) });
  const kept = structuredClone((await loadProject(ID)).variants);
  for (const words of ["Ułóż warianty", "Zaprojektuj dom z garażem"]) {
    const answer = await say(words);
    expect(answer.text).toContain("skasuje");
    expect((await loadProject(ID)).variants).toEqual(kept);
    expect(wantsReplaced(answer.choices[0].send)).toBe(true);
  }
  const changed = await say("Zmniejsz taras", 0);
  expect(changed.text).toMatch(/^(Zmieniłem|Rysunek)/);
  expect((await say("Ułóż warianty")).text).toContain("skasuje");
  const again = await say("Ułóż od nowa: Zaprojektuj dom z garażem");
  expect(again.text).toStartWith("Gotowe warianty");
  expect((await loadProject(ID)).brief.wishes.split("\n").at(-1)).toBe("Zaprojektuj dom z garażem");
});

test("the button that starts again keeps the wish and the kind of project after its colon", async () => {
  await say("Chcę dom wolnostojący z tarasem");
  await say("Ułóż od nowa: Ogród leśny, bez trawnika");
  const { skillId, brief, variants } = await loadProject(ID);
  expect([skillId, brief.wishes, variants.length]).toEqual(["garden", "Chcę dom wolnostojący z tarasem\nOgród leśny, bez trawnika", 2]);
  await say("Ułóż od nowa.");
  expect((await loadProject(ID)).brief.wishes).toBe(brief.wishes);
});

test("what the person does by hand while the agent works is kept", async () => {
  const agent = spyOn(fake, "fakeCall");
  const plain = agent.getMockImplementation() ?? fakeCall;
  const during = (what: string, change: () => Promise<unknown>) => {
    let done = false;
    agent.mockImplementation((async (request: Parameters<typeof fakeCall>[0]) => {
      if (!done && request.prompt.includes(what)) { done = true; await change(); }
      return plain(request);
    }) as typeof fakeCall);
  };
  try {
    const taller = async () => { await patchProject(ID, ({ zoning }) => ({ zoning: { ...zoning!, values: { ...zoning!.values, maxHeight: 6.5 } } })); };
    await say("Odczytaj plan");
    const change = service.patchProject;
    // The person types a limit after the agent has read the project and before it saves its own acceptance.
    const save = spyOn(service, "patchProject").mockImplementationOnce(async (...args) => { save.mockRestore(); await taller(); return change(...args); });
    expect((await say("Ułóż warianty")).text).toContain("zostawiam Twoje");
    expect((await loadProject(ID)).zoning).toMatchObject({ confirmed: false, values: { maxHeight: 6.5 } });
    await say("Ułóż warianty");

    const byHand = (await loadProject(ID)).variants.map((v) => ({ ...v, edited: true }));
    await patchProject(ID, { zoning: null });
    during("<resolution>", () => patchProject(ID, { variants: byHand }));
    expect((await say("Ułóż warianty")).text).toContain("skasuje");
    expect((await loadProject(ID)).variants).toEqual(byHand);
  } finally {
    agent.mockRestore();
  }
});

test("a place in words opens its plot, also in the middle of a talk about another one", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const words = decodeURIComponent(String(url).replaceAll("+", " "));
    if (words.includes("GetParcelByXY")) return new Response(`0\n${ID}|Dąbie 119|Szczecin (miasto)|SRID=4326;POLYGON((14.5 53.4,14.6 53.4,14.6 53.5,14.5 53.4))`);
    const row = { city: "Szczecin", street: "Lipowa", teryt: "326201", x: "204509", y: "627553" };
    return new Response(JSON.stringify(words.includes("Lipowa 5") ? { type: "address", results: { 1: { ...row, number: "5" } } } : words.includes("Lipowa 9") ? { type: "address", results: null } : { type: "street", results: { 1: row } }));
  }) as never;
  try {
    const shown = await say("Pokaż działkę w Szczecin, Lipowa 5", 0, null);
    expect(shown.card.parcelId).toBe(ID);
    expect(shown.steps).toEqual(["Szukanie działki", "Karta działki"]);
    expect(shown.text).toContain(`Szczecin, Lipowa 5: to działka ${ID}`);
    expect((await say("Dom wolnostojący w Szczecin, Lipowa 5", 0, null)).card).toMatchObject({ parcelId: ID, variants: 2 });
    const other = await say("Teraz inna działka w Szczecin, Lipowa 9", 0, { parcelId: "326201_1.4114.111/4" });
    expect(other.card).toBeUndefined();
    expect(other.map).toMatchObject({ label: "Szczecin, Lipowa", zoom: 17 });
  } finally { globalThis.fetch = real; }
});

test("buttons need no model", () => {
  expect([ID, `Pokaż działkę ${ID}`, "Odczytaj plan", "Ułóż warianty.", "Ułóż od nowa", "Ułóż od nowa: dom", "Dodaj drzewo"].map((t) => fromButton(t, ID))).toEqual(["show", "show", "zoning", "layout", "layout", "layout", null]);
});

test("an answer with a figure that is not known is not shown, and a change without layouts is a new layout", async () => {
  const read = (value: object, variants: string[] = []) => readCommand((async () => ({ value: { action: "question", skill: null, variant: null, answer: null, ...value }, usage: { input: 0, output: 0 } })) as never, { shown: "1 165 m², 62.50 m", variants, skills: [] }, "ile?");
  expect((await read({ answer: "Działka ma 1165 m² i 62,5 m." })).answer).toStartWith("Działka ma");
  expect((await read({ answer: "Wolno zabudować 40%." })).answer).toContain("Nie mam tej informacji");
  expect(await read({ action: "revise", skill: "x", variant: 3 })).toMatchObject({ action: "layout", skill: null, variant: null });
  expect((await read({ action: "revise", variant: 2 }, ["A", "B"])).variant).toBe(1);
});

test("the model is told the language of the message, not that of the plot data", async () => {
  const prompts: string[] = [];
  const call = (async ({ prompt }: { prompt: string }) => { prompts.push(prompt); return { value: { action: "question", skill: null, variant: null, answer: null, add: [], remove: [], asks: false }, usage: { input: 0, output: 0 } }; }) as never;
  for (const text of ["Czy mogę tu postawić dom?", "Can I build a house here?"]) await readCommand(call, { shown: "Plot, perimeter and zone", variants: [], skills: [] }, text);
  expect(prompts.map((p) => p.split("\n").at(-1))).toEqual(["Write the answer in Polish.", "Write the answer in English."]);
});

test("an unknown plot is an error in the stream, and other data is refused", async () => {
  expect((await say("Pokaż działkę 326201_1.4119.16/9", 0, { parcelId: 5 as never })).status).toBe(400);
  expect((await say("ile?", 0, { parcelId: "../x" })).errors[0]).toContain("Nie znaleziono działki");
});

test("the graph names real files and its boxes do not overlap", () => {
  expect(problems(GRAPH)).toEqual([]);
  for (const file of GRAPH.nodes.flatMap((n) => n.code ?? [])) expect([file, existsSync(file)]).toEqual([file, true]);
});

test("limits of another zone are read again before a design, and a rate read for another use stays marked", async () => {
  await say("Chcę dom wolnostojący z tarasem");
  const { zoning } = await loadProject(ID);
  await patchProject(ID, ({ brief }) => ({ zoning: { ...zoning!, area: "326201|older plan|9U", values: { ...zoning!.values, maxCoverage: 77 } }, brief: { ...brief, buildingType: "biuro" } }));
  expect((await say("Ile ma działka?")).card).toMatchObject({ zoningConfirmed: false });
  const again = await say("Ułóż warianty od nowa");
  expect(again.steps).toContain("Odczyt planu");
  const now = (await loadProject(ID)).zoning!;
  expect(now).toMatchObject({ area: zoning!.area!, confirmed: true, acceptedBy: "agent" });
  expect(now.values.maxCoverage).not.toBe(77);

  await patchProject(ID, ({ zoning }) => ({ zoning: { ...zoning!, confirmed: false, acceptedBy: undefined, rateUse: "sklep" } }));
  await say("Ułóż warianty od nowa");
  expect((await loadProject(ID)).zoning).toMatchObject({ confirmed: true, rateUse: "sklep" });
});

test("limits typed while the agent reads the plan are not accepted for the person", async () => {
  const agent = spyOn(fake, "fakeCall");
  const typed = { origin: "manual" as const, quotes: [], conditions: [], allowedBuildings: [], values: { maxCoverage: 11, maxFloorAreaRatio: null, minGreen: null, maxHeight: null, parkingPerDwelling: null, parkingPer1000: null }, confirmed: false };
  let changed = false;
  agent.mockImplementation((async (request: Parameters<typeof fakeCall>[0]) => {
    if (!changed && request.prompt.length > 5000) {
      changed = true;
      await patchProject(ID, { zoning: typed });
    }
    return fakeCall(request);
  }) as typeof fakeCall);
  try {
    const answer = await say("Chcę dom wolnostojący z tarasem");
    expect(changed).toBe(true);
    expect(answer.text).toContain("zostawiam Twoje");
    expect(answer.card).toMatchObject({ zoningConfirmed: false, variants: 0 });
    expect((await loadProject(ID)).zoning).toEqual(typed);
  } finally {
    agent.mockRestore();
  }
});

describe("with a project open beside the conversation", () => {
  const OTHER = "326201_1.2010.9/36";
  const rows = async () => (await (holder.parcelStore as ProjectStore).all(OLA.id)).map(({ project }) => project.parcelId).sort();

  test("the words are about the open project and not about the last card, and the answer names it", async () => {
    await say("Chcę dom wolnostojący z tarasem");
    await patchProject(OTHER, { name: "Ogród babci" });
    const answer = await say("Chcę ogród", 0, { parcelId: ID }, undefined, OTHER);
    expect(answer.card).toMatchObject({ parcelId: OTHER });
    expect(answer.text).toStartWith("Gotowe warianty (Ogród babci, działka 326201_1.2010.9/36): ");
    const before = await loadProject(ID);
    const changed = await say("Usuń pierwszą rabatę", 0, { parcelId: ID }, undefined, OTHER);
    expect(changed.text).toContain("(Ogród babci, działka 326201_1.2010.9/36)");
    expect(await loadProject(ID)).toEqual(before);
  });

  test("a plot named in the words wins over the open one", async () => {
    await patchProject(OTHER, { name: "Ogród babci" });
    expect((await say(`Pokaż działkę ${ID}`, 0, null, undefined, OTHER)).card).toMatchObject({ parcelId: ID });
  });

  test("a project that this person does not have gets a plain answer, and nothing is made or changed", async () => {
    await patchProject(ID, { name: "Dom" });
    signedInAs({ ...OLA, id: "ewa" });
    try {
      await (holder.parcelStore as ProjectStore).change("ewa", OTHER, () => ({ ...emptyProject(OTHER, null), name: "Ewy" }));
    } finally { signedInAs(OLA); }
    const before = await loadProject(ID);
    for (const open of [OTHER, "326201_1.9999.1", "no such number"]) for (const words of ["Chcę dom wolnostojący z tarasem", "Ile ma działka?", `Dodaj działkę ${OTHER}`]) {
      const answer = await say(words, 0, { parcelId: ID }, undefined, open);
      expect(answer.text).toBe(`Nie masz projektu działki ${open}, więc niczego nie zmieniam. Otwórz swój projekt albo napisz numer działki w wiadomości.`);
      expect([answer.card, answer.artifacts, answer.steps]).toEqual([undefined, [], []]);
    }
    expect(await rows()).toEqual([ID]);
    expect(await loadProject(ID)).toEqual(before);
    expect((await (holder.parcelStore as ProjectStore).get("ewa", OTHER))?.name).toBe("Ewy");
  });
});
