import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { POST } from "@/app/api/agent/chat/route";
import { asOla, OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { changesSite, fromSiteButton, siteWords } from "../agent/command";
import { findQuery } from "../locate";
import * as service from "../server/service";

const { loadProject, patchProject } = asOla(service);
const holder = globalThis as { parcelStore?: unknown };
const real = globalThis.fetch;
const before = process.env.MODEL;
beforeAll(() => { signedInAs(OLA); process.env.MODEL = "fake:demo"; });
beforeEach(async () => { holder.parcelStore = await emptyStore(); });
afterEach(() => { globalThis.fetch = real; });
afterAll(() => {
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL; else process.env.MODEL = before;
});

const MAIN = "326201_1.4119.16/9";
const BESIDE = "326201_1.4119.16/10";
const FAR = "326201_1.4114.111/4";
async function say(text: string, last: string | null = null) {
  const response = await POST(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, last: last && { parcelId: last } }) }));
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  const of = (type: string) => chunks.filter((c) => c.type === type);
  return { card: of("data-parcel").at(-1)?.data, choices: of("data-choices").at(-1)?.data as { label: string; send: string }[], artifact: of("data-artifact").at(-1)?.data, text: of("text-delta").map((c) => c.delta).join(" "), errors: of("error").map((c) => c.errorText) };
}
/** The register, which knows these plots by id and by number. */
function register(...ids: string[]) {
  globalThis.fetch = (async (url: string) => {
    const words = decodeURIComponent(String(url).replaceAll("+", " "));
    if (words.includes("/uug/")) return new Response(JSON.stringify({ type: "city", results: { 1: { city: "Szczecin", teryt: "326201", x: "204509", y: "627553" } } }));
    const found = ids.filter((id) => words.includes(`id=${id}&`) || (words.includes("GetParcelByIdOrNr") && words.includes(` ${id.split(".").at(-1)}&`)));
    return new Response(found.length ? `${found.length}\n${found.map((id) => `${id}|Dąbie|Szczecin (miasto)|SRID=4326;POLYGON((14.5 53.4,14.6 53.4,14.6 53.5,14.5 53.4))`).join("\n")}` : "-1 brak wyników");
  }) as never;
}

test("two ids open one site, the wish is done on it, and a button opens the first plot alone", async () => {
  const opened = await say(`${MAIN} i ${BESIDE}`);
  expect(opened.errors).toEqual([]);
  expect(opened.card).toMatchObject({ parcelId: MAIN, plots: [MAIN, BESIDE], area: expect.closeTo(2077, 0) });
  expect(opened.text).toContain("Połączyłem w jeden teren działki 16/9, 16/10.");
  expect(opened.text).toContain("Nie sprawdzono, czyje są");
  expect(opened.artifact).toMatchObject({ key: MAIN, name: expect.stringContaining("Teren: działki 16/9, 16/10") });

  const again = await say(`Pokaż działki ${BESIDE} i ${MAIN}`);
  expect(again.card).toMatchObject({ parcelId: MAIN, plots: [MAIN, BESIDE] });
  expect(again.text).not.toContain("Połączyłem");

  const alone = await say(opened.choices[0]!.send, MAIN);
  expect(alone.card.plots).toBeUndefined();
  expect((await loadProject(MAIN)).plots).toBeUndefined();
});

test("a house is laid out on the plots named in the message, and the ids do not stay in the wishes", async () => {
  const made = await say(`Zaprojektuj dom na działkach ${MAIN}, ${BESIDE}`);
  expect(made.errors).toEqual([]);
  expect(made.card).toMatchObject({ plots: [MAIN, BESIDE], variants: 2 });
  expect((await loadProject(MAIN)).brief.wishes).toBe("Zaprojektuj dom na działkach");
});

test("plots are added and taken out by their numbers, and a project with layouts is asked about first", async () => {
  const added = await say("Dodaj działkę 16/10", MAIN);
  expect(added.errors).toEqual([]);
  expect(added.card.plots).toEqual([MAIN, BESIDE]);
  expect((await say("Dodaj działkę 16/10", MAIN)).text).toContain("Teren ma już takie działki");
  expect((await say(`Odłącz działkę ${BESIDE}`, MAIN)).card.plots).toBeUndefined();
  expect((await say(`Dodaj działkę ${BESIDE}`, MAIN)).card).toMatchObject({ parcelId: MAIN, plots: [MAIN, BESIDE] });
  expect((await say("Odłącz działkę 16/9", MAIN)).text).toContain("główną działką");

  expect((await say("Zaprojektuj dom", MAIN)).card.variants).toBe(2);
  const asked = await say("Odłącz działkę 16/10", MAIN);
  expect(asked.text).toContain("Poza terenem znajdą się");
  expect(asked.choices).toHaveLength(1);
  expect((await loadProject(MAIN)).plots).toEqual([MAIN, BESIDE]);
  const done = await say(asked.choices[0]!.send, MAIN);
  expect(done.card).toMatchObject({ parcelId: MAIN, variants: 2, area: expect.closeTo(1039, 0) });
  expect(done.card.plots).toBeUndefined();
});

test("a question whether plots can be joined is checked and offered, and nothing changes before the person agrees", async () => {
  const asked = await say("Czy mogę połączyć tę działkę z 16/10?", MAIN);
  expect(asked.errors).toEqual([]);
  expect(asked.text).toStartWith("Tak, te działki się stykają");
  expect(asked.text).toContain("Po zmianie obejmie: 16/9, 16/10. Zmienić?");
  expect((await loadProject(MAIN)).plots).toBeUndefined();
  expect((await say(`Can I join this plot with ${BESIDE}?`, MAIN)).text).toStartWith("Yes, these plots touch");
  expect((await say(`Czy mogę połączyć tę działkę z ${FAR}?`, MAIN)).text).not.toContain("Tak");
  expect((await loadProject(MAIN)).plots).toBeUndefined();
  expect((await say(asked.choices[0]!.send, MAIN)).card.plots).toEqual([MAIN, BESIDE]);

  const out = await say("Czy mogę odłączyć działkę 16/10?", MAIN);
  expect(out.text).toStartWith("Tak, mogę zmienić działki tego terenu.");
  expect((await loadProject(MAIN)).plots).toEqual([MAIN, BESIDE]);
});

test("plots that do not touch are not joined, and each can be opened alone with the same wish", async () => {
  const refused = await say(`Zaprojektuj dom na ${MAIN} i ${FAR}`);
  expect(refused.errors).toEqual([]);
  expect(refused.text).toContain("Którą otworzyć osobno?");
  expect(refused.choices.map(({ send }) => send)).toEqual([`${MAIN}: Zaprojektuj dom na`, `${FAR}: Zaprojektuj dom na`]);
  expect((await loadProject(MAIN)).plots).toBeUndefined();
});

test("numbers with a precinct, or beside an open plot, open one site", async () => {
  register(MAIN, BESIDE);
  expect((await say("Pokaż działki 16/9 i 16/10, obręb Dąbie, Szczecin")).card).toMatchObject({ parcelId: MAIN, plots: [MAIN, BESIDE] });
  holder.parcelStore = await emptyStore();
  expect((await say("Pokaż działki 16/9, 16/10", FAR)).card).toBeUndefined();
  expect((await say("Pokaż działki 16/9, 16/10", MAIN)).card).toMatchObject({ plots: [MAIN, BESIDE] });
});

test("several numbers are looked for in one precinct", async () => {
  const query = { city: "Szczecin", street: null, number: null, precinct: "Dąbie", plot: "16/9", others: ["16/10"], onlyPlace: true };
  register(MAIN, BESIDE, "326201_1.4114.16/9");
  expect((await findQuery(query)).places.map(({ id }) => id)).toEqual([MAIN, BESIDE]);
  register(MAIN);
  expect(await findQuery(query)).toMatchObject({ places: [], problem: { pl: expect.stringContaining("16/10") } });
  register(MAIN, BESIDE, "326201_1.4114.16/9", "326201_1.4114.16/10");
  expect(await findQuery(query)).toMatchObject({ places: [], problem: { pl: expect.stringContaining("w kilku obrębach") } });
});

test("the words of the buttons are read back, and other words are not taken for them", () => {
  for (const sure of [true, false]) for (const words of Object.values(siteWords([MAIN, BESIDE], sure, "Dom: parterowy")))
    expect(fromSiteButton(words)).toEqual({ ids: [MAIN, BESIDE], sure, wish: "Dom: parterowy" });
  expect(fromSiteButton(siteWords([MAIN], false).pl)).toEqual({ ids: [MAIN], sure: false, wish: "" });
  for (const text of ["Pokaż teren", "Pokaż teren zielony", `Pokaż działkę ${MAIN}`]) expect(fromSiteButton(text)).toBeNull();
  expect([changesSite(`Dodaj działkę ${BESIDE}`), changesSite(`połącz z ${BESIDE}`), changesSite(`Remove plot ${BESIDE}`), changesSite(`Czy mogę połączyć tę działkę z ${BESIDE}?`), changesSite(`Czy da się usunąć ${BESIDE}?`)]).toEqual([true, true, true, true, true]);
  for (const text of [`${BESIDE}: dodaj garaż`, `Add a garage on ${BESIDE}`, `Pokaż ${BESIDE} i usuń stamtąd szopę`]) expect(changesSite(text)).toBe(false);
});

test("naming some plots of a site keeps the others, and other plots replace them only after a question", async () => {
  await say(`${MAIN} i ${BESIDE}`);
  expect((await say(`Pokaż ${MAIN}`, MAIN)).card.plots).toEqual([MAIN, BESIDE]);
  const site = spyOn(service, "changeSite");
  try {
    await patchProject(MAIN, { plots: [MAIN, BESIDE, FAR] });
    await say(`Czy na ${BESIDE} i ${MAIN} zmieści się dom?`, MAIN);
    expect(site).not.toHaveBeenCalled();
    expect((await loadProject(MAIN)).plots).toEqual([MAIN, BESIDE, FAR]);
    await patchProject(MAIN, { plots: [MAIN, FAR], variants: [] });
    const asked = await say(`Pokaż ${MAIN} i ${BESIDE}`, MAIN);
    expect(asked.text).toContain("Po zmianie obejmie: 16/9, 16/10. Zmienić?");
    expect((await loadProject(MAIN)).plots).toEqual([MAIN, FAR]);
    expect((await say(asked.choices[0]!.send, MAIN)).card.plots).toEqual([MAIN, BESIDE]);
  } finally { site.mockRestore(); }
});
