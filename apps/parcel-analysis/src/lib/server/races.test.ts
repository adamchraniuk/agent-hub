import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GET as dxf } from "@/app/api/export/dxf/route";
import { GET as pdf } from "@/app/api/export/pdf/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { GET as orthophoto } from "@/app/api/orthophoto/route";
import { PUT as project } from "@/app/api/project/route";
import * as fake from "@/testing/fakeModel";
import { inLanguage } from "language/server";
import { asPerson } from "./owner";
import { asOla, OLA, signedInAs, signedOut } from "@/testing/people";
import { ProviderFailure } from "../agent/model";
import * as geometry from "../geo/measure";
import { bounds } from "../geo/polygon";
import { type Project, projectPatch } from "../project";
import * as real from "./service";
import { emptyStore } from "@/testing/store";

const service = asOla(real);
const RECT = "326201_1.2010.9/36";
const NO_PLAN = "326201_1.4114.111/4";
/** Precinct 9999 does not exist, so the files of this parcel in the local cache belong to this test only. */
const LIVE = "206101_1.9999.1";
const cached = (kind: string) => join(process.cwd(), ".local", "cache", `${LIVE}.${kind}`);
const removeCached = () => ["json", "jpg", "standard.jpg", "plan.json", "plan-cuts.json", "plan-layer.png", "plan-near.png", "plan-wide.png"].forEach((kind) => rmSync(cached(kind), { force: true }));

const holder = globalThis as { parcelStore?: unknown; parcelCards?: unknown; parcelFetches?: unknown };
const model = process.env.MODEL;
const answers = { requests: 0, height: "150.1", photo: new Uint8Array() as Uint8Array };
const network = spyOn(globalThis, "fetch");
const plain = fake.fakeCall;
const agent = spyOn(fake, "fakeCall");

beforeAll(() => { signedInAs(OLA); process.env.MODEL = "fake:demo"; });
beforeEach(async () => {
  removeCached();
  delete holder.parcelCards;
  delete holder.parcelFetches;
  holder.parcelStore = await emptyStore();
  Object.assign(answers, { requests: 0, height: "150.1" });
  network.mockImplementation((async (input: unknown) => {
    answers.requests++;
    const url = String(input);
    if (url.includes("uldk")) return new Response("0\nx|Test|Białystok (miasto)|SRID=2180;POLYGON((780000 590000,780030 590000,780030 590040,780000 590040,780000 590000))");
    if (url.includes("nmt")) return new Response(answers.height);
    if (url.includes("ORTO")) return new Response(answers.photo as BodyInit);
    if (url.includes("arcgis")) return new Response('{"features":[]}');
    if (url.includes("dzialki")) return new Response(`<wfs:FeatureCollection><wfs:member><ms:ID_DZIALKI>${LIVE}</ms:ID_DZIALKI></wfs:member></wfs:FeatureCollection>`);
    return new Response('<wfs:FeatureCollection numberMatched="1"></wfs:FeatureCollection>');
  }) as unknown as typeof fetch);
});
afterEach(removeCached);
afterAll(() => {
  network.mockRestore();
  agent.mockRestore();
  delete holder.parcelStore;
  signedOut();
  if (model === undefined) delete process.env.MODEL;
  else process.env.MODEL = model;
});

/** Runs `change` once, while the agent waits for the model. */
const during = (change: () => Promise<unknown>) => agent.mockImplementationOnce((async (request: Parameters<typeof plain>[0]) => {
  await change();
  return plain(request);
}) as typeof plain);
const put = (id: string, patch: unknown) =>
  project(new Request("http://localhost/x", { method: "PUT", body: JSON.stringify({ id, patch }), headers: { "Content-Type": "application/json" } }));
async function ready(): Promise<Project> {
  const { zoning } = await service.readZoning(RECT);
  await service.patchProject(RECT, { zoning: { ...zoning!, confirmed: true } });
  return service.generateLayouts(RECT);
}

describe("changes while the agent works", () => {
  test("a suggestion of another skill removes the layouts, the same skill keeps them", async () => {
    await ready();
    await service.patchProject(RECT, { brief: { buildingType: "bliźniak", minArea: null, wishes: "" } });
    expect((await service.suggest(RECT)).variants).toHaveLength(2);
    await service.patchProject(RECT, { brief: { buildingType: "dom", minArea: null, wishes: "" } });
    expect(await service.suggest(RECT)).toMatchObject({ skillId: "detached-house", variants: [] });
  });
  test("layouts for a skill that is no longer chosen are not stored", async () => {
    await ready();
    during(() => service.patchProject(RECT, { skillId: "detached-house", variants: [] }));
    await expect(service.generateLayouts(RECT)).rejects.toBeInstanceOf(service.LayoutRefused);
    expect((await service.loadProject(RECT))).toMatchObject({ skillId: "detached-house", variants: [] });
  });
  test("a manual move during a revision is kept", async () => {
    const { variants } = await ready();
    const moved = variants.map((v) => ({ ...v, edited: true, layout: { ...v.layout, elements: v.layout.elements.map((e) => (e.kind === "building" ? { ...e, x: 1.23 } : e)) } }));
    during(() => service.patchProject(RECT, { variants: moved }));
    await expect(service.reviseLayout(RECT, 0, "mniejszy taras")).rejects.toBeInstanceOf(service.LayoutRefused);
    expect((await service.loadProject(RECT)).variants).toEqual(moved);
  });
  test("a request in words says which changes by hand the agent took back, and the layout still counts as changed by hand", async () => {
    const { variants } = await ready();
    const base = variants[0]!.layout.elements;
    const building = base.find((e) => e.kind === "building")!;
    await service.patchProject(RECT, { variants: variants.map((v, i) => (i ? v : { ...v, edited: true, base, layout: { ...v.layout, elements: base.map((e) => (e === building ? { ...e, x: e.x + 3 } : e)) } })) });
    const { notice, variants: [first] } = await service.reviseLayout(RECT, 0, "mniejszy taras");
    expect(notice).toContain(building.label);
    expect(first).toMatchObject({ edited: true });
    expect(first!.base).toBeUndefined();
    expect((await service.reviseLayout(RECT, 1, "mniejszy taras")).notice).toBe("");
    expect(await service.loadProject(RECT)).not.toHaveProperty("notice");
  });
  test("a manual move while new layouts are made is kept", async () => {
    const { variants } = await ready();
    const moved = variants.map((v) => ({ ...v, edited: true, base: v.layout.elements, layout: { ...v.layout, elements: v.layout.elements.map((e) => (e.kind === "building" ? { ...e, x: 1.23 } : e)) } }));
    during(() => service.patchProject(RECT, { variants: moved }));
    await expect(service.generateLayouts(RECT)).rejects.toBeInstanceOf(service.LayoutRefused);
    expect((await service.loadProject(RECT)).variants).toEqual(moved);
  });
  test("one variant that fails does not take the other one with it", async () => {
    await ready();
    agent.mockImplementationOnce(() => Promise.reject(new ProviderFailure("HTTP 529")));
    const result = await service.generateLayouts(RECT);
    expect(result.variants.map((v) => v.layout.name)).toEqual(["Więcej zieleni"]);
    expect(result.notice).toContain("HTTP 529");
    expect((await service.loadProject(RECT))).not.toHaveProperty("notice");
  });
});

test("many who open one plot for the first time ask the registers once", async () => {
  const quick = network.getMockImplementation()!;
  network.mockImplementation((async (...args: Parameters<typeof fetch>) => { await Bun.sleep(5); return quick(...args); }) as typeof fetch);
  await service.loadCard(LIVE);
  const once = answers.requests;
  removeCached();
  answers.requests = 0;
  const cards = await Promise.all(Array.from({ length: 8 }, () => service.loadCard(LIVE)));
  expect(new Set(cards.map(({ card }) => card.id))).toEqual(new Set([LIVE]));
  expect(answers.requests).toBe(once);
  expect(readdirSync(join(process.cwd(), ".local", "cache")).filter((f) => f.endsWith(".tmp"))).toEqual([]);
});

test("a person with too many tasks at once gets 429, and the usual few are all done", async () => {
  await ready();
  const make = () => layouts(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ id: RECT }), headers: { "Content-Type": "application/json" } }));
  const statuses = (await Promise.all(Array.from({ length: 9 }, make))).map((r) => r.status);
  expect(statuses.filter((s) => s === 429)).toHaveLength(3);
  expect(statuses.filter((s) => s === 200)).toHaveLength(6);
  expect((await make()).status).toBe(200);
});

describe("a parcel with a source that fails", () => {
  test("is fetched once and again only on refresh", async () => {
    answers.height = "0.0";
    expect((await service.loadCard(LIVE)).card.failed).toEqual(["heights"]);
    answers.requests = 0;
    expect((await put(LIVE, { skillReason: "x" })).status).toBe(200);
    expect((await service.loadCard(LIVE)).card.failed).toEqual(["heights"]);
    expect(answers.requests).toBe(0);
    answers.height = "150.1";
    expect((await service.loadCard(LIVE, true)).card.failed).toEqual([]);
  });
  test("a refresh with more gaps does not replace better data", async () => {
    await service.loadCard(LIVE);
    answers.height = "0.0";
    const { card, stale } = await service.loadCard(LIVE, true);
    expect(card.failed).toEqual([]);
    expect(stale).toContain("NMT");
  });
  test("a save needs no public service, and a plot that nobody opened has no project", async () => {
    expect((await put(LIVE, { skillReason: "x" })).status).toBe(404);
    expect(answers.requests).toBe(0);
    await service.loadCard(LIVE);
    answers.requests = 0;
    expect((await put(LIVE, { skillReason: "x" })).status).toBe(200);
    expect(answers.requests).toBe(0);
  });
});

test("a register that does not list the sheets of a plan once is not taken for a plan without a drawing", async () => {
  const before = network.getMockImplementation()!;
  let broken = true;
  const member = '<wfs:member><app-mpzp:AktPlanowaniaPrzestrzennego><app-mpzp:lokalnyId>1</app-mpzp:lokalnyId><app-mpzp:tytul>Plan</app-mpzp:tytul><app-mpzp:legal xlink:href="x/ProcessStepGeneralValue/legalForce"/><app-mpzp:rysunek xlink:href="a/RysunekAktuPlanowaniaPrzestrzennego/7"/><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>779000 589000 781000 589000 781000 591000 779000 591000 779000 589000</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></app-mpzp:AktPlanowaniaPrzestrzennego></wfs:member>';
  network.mockImplementation((async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("RysunekAktu") && broken) throw new Error("timeout");
    if (url.includes("AktPlanowaniaPrzestrzennego") && !url.includes("RysunekAktu")) return new Response(`<wfs:FeatureCollection numberMatched="1">${member}</wfs:FeatureCollection>`);
    return before(input as string, init);
  }) as typeof fetch);
  const { card } = await service.loadCard(LIVE);
  expect(card.localPlan).toMatchObject({ title: "Plan", drawing: true });
  await expect(service.loadDrawing(LIVE)).rejects.toThrow(/nie odpowiada|does not answer/);
  const keep = (plan: string) => {
    const place = { box: { minX: 0, minY: 0, maxX: 1, maxY: 1 }, width: 1, height: 1 };
    writeFileSync(cached("plan-cuts.json"), JSON.stringify({ plan, drawing: "https://a.pl/x.tif", places: { layer: place, near: place, wide: place } }));
    for (const name of ["layer", "near", "wide"]) writeFileSync(cached(`plan-${name}.png`), name);
  };
  const act = (JSON.parse(readFileSync(cached("json"), "utf8")) as { localPlans: { id: string }[] }).localPlans[0]!.id;
  keep(act);
  expect((await service.loadDrawing(LIVE)).image).toBe(`data:image/png;base64,${btoa("layer")}`);
  keep("an older plan");
  await expect(service.loadDrawing(LIVE)).rejects.toThrow(/nie odpowiada|does not answer/);
  writeFileSync(cached("plan.json"), JSON.stringify({ plan: act, zones: [{ symbol: "5MN", share: 100 }], lines: [], inResolution: true }));
  delete holder.parcelCards;
  expect((await service.readZoning(LIVE, undefined, undefined, true)).notice).toMatch(/Nie udało się odczytać rysunku planu/);
  expect((await service.loadCard(LIVE)).card.localPlan!.zone).toBe("5MN");
  const { zoning } = await service.loadProject(LIVE);
  const typed = { ...zoning!, values: { ...zoning!.values, maxCoverage: 33, minGreen: 44 }, confirmed: true };
  await service.patchProject(LIVE, { zoning: typed });
  rmSync(cached("plan.json"));
  delete holder.parcelCards;
  const failed = await service.readZoning(LIVE);
  expect(failed.notice).toMatch(/Nie udało się odczytać rysunku planu/);
  expect(failed.zoning).toEqual(typed);
  expect((await service.loadProject(LIVE)).zoning).toEqual(typed);
  writeFileSync(cached("plan.json"), JSON.stringify({ plan: act, zones: [{ symbol: "5MN", share: 100 }], lines: [], inResolution: true }));
  delete holder.parcelCards;
  broken = false;
  await service.patchProject(LIVE, { zoneSymbol: "7U" });
  expect((await service.readZoning(LIVE, undefined, undefined, true)).notice).not.toMatch(/rysunk/);
  await expect(service.loadDrawing(LIVE)).rejects.toThrow(/nie podaje rysunku|gives no drawing/);
  expect((await service.loadCard(LIVE)).card.localPlan).toMatchObject({ drawing: false });
});

test("the layer of a demo plot comes from the saved data, and one without a plan asks no service either", async () => {
  const { image, box } = await service.loadDrawing(RECT);
  expect(image).toStartWith("data:image/png;base64,");
  const { card } = await service.loadCard(RECT);
  expect(card).toMatchObject({ fromFixture: true, localPlan: { drawing: true, zone: "1MN", zoneRead: "1MN" } });
  const plot = bounds(card.polygon[0]!);
  expect([box.minX < plot.minX, box.minY < plot.minY, box.maxX > plot.maxX, box.maxY > plot.maxY]).toEqual([true, true, true, true]);
  await expect(service.loadDrawing(NO_PLAN)).rejects.toThrow(/nie podaje rysunku|gives no drawing/);
  expect((await service.loadCard(NO_PLAN)).card).toMatchObject({ fromFixture: true, localPlan: null });
  expect(answers.requests).toBe(0);
});

test("an answer that is not a photo is not kept", async () => {
  const photo = () => orthophoto(new Request(`http://localhost/x?id=${LIVE}`));
  answers.photo = new TextEncoder().encode("<ServiceExceptionReport/>");
  expect((await photo()).status).toBe(502);
  expect(existsSync(cached("jpg"))).toBe(false);
  answers.photo = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]);
  expect((await photo()).status).toBe(200);
  expect(existsSync(cached("jpg"))).toBe(true);
});

test("the standard photo stands in for the detailed one and does not take its place", async () => {
  const photo = async () => new Uint8Array(await (await orthophoto(new Request(`http://localhost/x?id=${LIVE}`))).arrayBuffer()).at(-1);
  await service.loadCard(LIVE);
  const before = network.getMockImplementation()!;
  network.mockImplementation((async (input: unknown) => {
    if (String(input).includes("HighResolution")) throw new Error("timeout");
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 7]));
  }) as typeof fetch);
  expect(await photo()).toBe(7);
  expect(existsSync(cached("jpg"))).toBe(false);
  network.mockImplementation(before);
  answers.requests = 0;
  expect(await photo()).toBe(7);
  expect(answers.requests).toBe(0);
  const old = new Date(Date.now() - 2 * 86_400_000);
  utimesSync(cached("standard.jpg"), old, old);
  answers.photo = new Uint8Array([0xff, 0xd8, 0xff, 9]);
  expect(await photo()).toBe(9);
  expect(existsSync(cached("jpg"))).toBe(true);
});

test("the PDF says that nobody confirmed the values and which one is not from the plan", async () => {
  const { zoning } = await ready();
  const text = async () => {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const file = await pdf(new Request(`http://localhost/x?id=${encodeURIComponent(RECT)}`));
    return (await extractText(await getDocumentProxy(new Uint8Array(await file.arrayBuffer())), { mergePages: true })).text.replace(/\s+/g, " ");
  };
  expect(await text()).not.toContain("nie są zatwierdzone");
  await service.patchProject(RECT, { zoning: { ...zoning!, confirmed: false, values: { ...zoning!.values, maxCoverage: 90 } } });
  const edited = await text();
  expect(edited).toContain("nie są zatwierdzone");
  expect(edited).toContain("Założenie użytkownika 90");
  expect(edited).not.toContain("Plan miejscowy 90");
});

test("the parking rate remembers the use it was read for, also after a save", async () => {
  await service.patchProject(RECT, { brief: { buildingType: " sklep ", minArea: null, wishes: "" } });
  const { zoning } = await service.readZoning(RECT);
  expect(zoning?.rateUse).toBe("sklep");
  expect((await (await put(RECT, { zoning: { ...zoning!, confirmed: true } })).json()) as Project).toMatchObject({ zoning: { rateUse: "sklep" } });
});

test("the DXF names the assumptions, the broken rules and that it is not a survey", async () => {
  const { zoning, variants } = await ready();
  const text = async () => {
    const file = await dxf(new Request(`http://localhost/x?id=${encodeURIComponent(RECT)}`));
    const lines = (await file.text()).split("\r\n");
    const values = lines.filter((_, i) => i % 2 === 1);
    return { notes: values.join(" ").replace(/\\U\+([0-9A-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))), circles: values.filter((v) => v === "CIRCLE").length };
  };
  const before = await text();
  expect(before.notes).toContain("To nie jest pomiar");
  expect(before.notes).not.toContain("NIESPEŁNIONE");
  expect(before.circles).toBe(0);
  await service.patchProject(RECT, {
    zoning: { ...zoning!, confirmed: false }, assumptions: { access: [1, 1] },
    variants: variants.map((v) => ({ ...v, layout: { ...v.layout, elements: v.layout.elements.map((e) => (e.kind === "building" ? { ...e, x: 500 } : e)) } })),
  });
  const after = await text();
  expect(after.notes).toContain("NIESPEŁNIONE: Wszystko mieści się na działce");
  expect(after.notes).toContain("nie są zatwierdzone");
  expect(after.notes).toContain("założenie użytkownika");
  expect(after.circles).toBe(1);
});

test("a card is measured once for its data and language", async () => {
  const measured = spyOn(geometry, "measure");
  try {
    const first = await service.loadCard(RECT);
    expect(await service.loadCard(RECT)).toEqual(first);
    expect(measured).toHaveBeenCalledTimes(1);
    const { card } = await inLanguage("en", () => service.loadCard(RECT));
    expect(card.gaps).not.toEqual(first.card.gaps);
    expect((await service.loadCard(RECT)).card.gaps).toEqual(first.card.gaps);
    await service.loadCard(LIVE);
    answers.height = "151.1";
    const before = measured.mock.calls.length;
    await service.loadCard(LIVE, true);
    expect(measured.mock.calls.length).toBe(before + 1);
  } finally {
    measured.mockRestore();
  }
});

test("one person cannot make the registers work without end", async () => {
  await service.loadCard(LIVE);
  for (let i = 1; i < 20; i++) expect((await service.loadCard(LIVE, true)).stale).toBeNull();
  answers.requests = 0;
  expect((await service.loadCard(LIVE, true)).stale).toContain("20 razy");
  removeCached();
  await expect(service.loadCard(LIVE)).rejects.toThrow("20 razy");
  expect(answers.requests).toBe(0);
  expect((await asPerson("jan", () => real.loadCard(LIVE))).card.id).toBe(LIVE);
});

test("limits typed while the plan was read stay, and the reading says so", async () => {
  const { zoning } = await service.readZoning(RECT);
  const typed = { ...zoning!, values: { ...zoning!.values, maxCoverage: 11 }, confirmed: true };
  during(() => service.patchProject(RECT, { zoning: typed }));
  const read = await service.readZoning(RECT);
  expect(read.zoning).toEqual(typed);
  expect(read.notice).toContain("zmieniły się");
  expect((await service.loadProject(RECT)).zoning).toEqual(typed);
  expect((await service.readZoning(RECT)).notice).toBe("");
});

test("an outline with too many points is saved with fewer, so that the person can change it", async () => {
  await ready();
  await service.patchProject(RECT, { skillId: "garden", variants: [] });
  const round = (corners: number) => Array.from({ length: corners }, (_, i) => ({ x: 15 + 3 * Math.cos((i / corners) * 6.283), y: 8 + 3 * Math.sin((i / corners) * 6.283) }));
  agent.mockImplementation((async (request: Parameters<typeof plain>[0]) => {
    const answer = await plain(request);
    if (!request.prompt.startsWith("<garden>")) return answer;
    const value = answer.value as { elements: { shape: string; points: unknown }[] };
    const [shaped] = value.elements.filter((e) => e.points);
    return { ...answer, value: { ...value, elements: value.elements.map((e) => (e === shaped ? { ...e, points: round(900) } : e)) } };
  }) as typeof plain);
  try {
    const { variants } = await service.generateLayouts(RECT);
    expect(variants.length).toBeGreaterThan(0);
    expect(projectPatch.safeParse({ variants }).success).toBe(true);
  } finally {
    agent.mockImplementation(plain);
  }
});

test("an export of a garden does not load the photo, and one person makes three at once", async () => {
  await service.patchProject(RECT, { skillId: "garden", variants: [] });
  await service.generateLayouts(RECT);
  const files = spyOn(await import("node:fs/promises"), "readFile");
  try {
    const get = () => dxf(new Request(`http://localhost/x?id=${encodeURIComponent(RECT)}`));
    expect((await get()).status).toBe(200);
    expect(files.mock.calls.filter(([path]) => String(path).endsWith(".jpg"))).toEqual([]);
    expect((await Promise.all(Array.from({ length: 9 }, get))).filter((r) => r.status === 429)).toHaveLength(6);
  } finally {
    files.mockRestore();
  }
});

test("a suggestion for somebody who left does not ask the model and is not saved", async () => {
  await service.patchProject(RECT, { brief: { buildingType: "dom", minArea: null, wishes: "" } });
  agent.mockClear();
  await expect(service.suggest(RECT, AbortSignal.abort(new Error("left")))).rejects.toThrow("left");
  expect(agent).not.toHaveBeenCalled();
  expect((await service.loadProject(RECT)).skillReason).toBe("");
});

test("what one person typed about a plot is not in the card of another", async () => {
  const saved = JSON.parse(await Bun.file("fixtures/parcels/326201_1.4119.16-9.json").text());
  await Bun.write(cached("json"), JSON.stringify({ ...saved, id: LIVE, landUse: [], zones: [], buildingLines: [], unavailable: ["zones", "buildingLines", "landUse"] }));
  const cardOf = (person: string) => asPerson(person, async () => (await real.loadCard(LIVE)).card);
  const typed = (person: string, zoneSymbol: string, side: number) => asPerson(person, async () => {
    const [a, b] = (await real.loadCard(LIVE)).card.edges[side]!.segment;
    await real.patchProject(LIVE, { zoneSymbol, assumptions: { access: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } });
  });
  const roads = (card: Awaited<ReturnType<typeof cardOf>>) => card.edges.flatMap((e, i) => (e.road ? [i] : []));
  const untouched = await cardOf("ewa");
  await typed("ola", "3MN", 2);
  await typed("jan", "5U", 1);
  const measured = spyOn(geometry, "measure");
  try {
    const [ola, jan, ewa] = [await cardOf("ola"), await cardOf("jan"), await cardOf("ewa")];
    expect([ola.localPlan?.zone, jan.localPlan?.zone]).toEqual(["3MN", "5U"]);
    expect([roads(ola), roads(jan), roads(ewa)]).toEqual([[2], [1], []]);
    expect(ewa).toEqual(untouched);
    expect(measured).not.toHaveBeenCalled();
    expect(() => { ola.measurements.area = 1; }).toThrow();
    expect(() => { ola.gaps.push(ola.gaps[0]!); }).toThrow();
  } finally {
    measured.mockRestore();
  }
});

test("a save from an old window does not write over what was saved meanwhile", async () => {
  const save = async (skillReason: string, version?: string) => {
    const response = await project(new Request("http://localhost/x", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: RECT, patch: { skillReason }, version }) }));
    return { status: response.status, body: (await response.json()) as { version: string; error: string } };
  };
  const first = await save("a", "");
  expect(first.status).toBe(200);
  const second = await save("b", first.body.version);
  expect(second.status).toBe(200);
  const old = await save("c", first.body.version);
  expect([old.status, old.body.error]).toEqual([412, expect.stringContaining("zmienił się")]);
  expect((await service.loadProject(RECT)).skillReason).toBe("b");
});
