import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { GET as waiting } from "@/app/api/agent/waiting/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { PUT as project } from "@/app/api/project/route";
import { GET as projects } from "@/app/api/projects/route";
import { GET as states } from "@/app/api/projects/states/route";
import { POST as site } from "@/app/api/site/route";
import { POST as zoning } from "@/app/api/zoning/route";
import { goodElements, layoutOf } from "@/testing/cards";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { DEMO_BESIDE } from "../demo";
import * as rules from "../rules/check";
import { emptyProject, type Project, type Variant } from "../project";
import { isWaiting, type ListedProject } from "../projectList";
import type { ProjectStore } from "./store";
import type { WaitingPlot } from "./waiting";

const NARROW = "326201_1.4119.16/9";
const RECT = "326201_1.2010.9/36";
const SERVICE = "326201_1.4209.93/7";
/** Precinct 9999 does not exist, so nothing is saved for it. */
const UNSAVED = "326201_1.9999.1";
const holder = globalThis as { parcelStore?: ProjectStore };
const model = process.env.MODEL;
const network = spyOn(globalThis, "fetch");
beforeAll(() => { process.env.MODEL = "fake:demo"; });
beforeEach(async () => {
  signedInAs(OLA);
  holder.parcelStore = await emptyStore();
  network.mockClear();
  network.mockImplementation((async () => { throw new Error("no network in this test"); }) as unknown as typeof fetch);
});
afterAll(() => {
  delete holder.parcelStore;
  signedOut();
  network.mockRestore();
  if (model === undefined) delete process.env.MODEL;
  else process.env.MODEL = model;
});

const send = async (route: (r: Request) => Promise<Response>, body: unknown, method = "POST") => {
  const response = await route(new Request("http://localhost/x", { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
  const answer = (await response.json()) as Project;
  expect([response.status, answer]).toEqual([200, answer]);
  return answer;
};
const save = (id: string, patch: object) => send(project, { id, patch }, "PUT");
async function asked(language = "pl"): Promise<WaitingPlot[]> {
  const response = await waiting(new Request("http://localhost/api/agent/waiting", { headers: { "accept-language": language } }));
  expect(response.status).toBe(200);
  return ((await response.json()) as { things: WaitingPlot[] }).things;
}

async function designed(id: string, skillId: string): Promise<Project> {
  await save(id, { skillId });
  const read = await send(zoning, { id });
  await save(id, { zoning: { ...read.zoning!, confirmed: true } });
  return send(layouts, { id });
}
/** The same variant with its first element far outside the plot. */
const outside = (variant: Variant): Variant => ({ ...variant, layout: { ...variant.layout, elements: variant.layout.elements.map((e, i) => (i ? e : { ...e, x: e.x + 300 })) } });
const broken = async (id: string, skillId: string) => {
  const { variants } = await designed(id, skillId);
  return save(id, { variants: variants.map(outside) });
};
const DECISION = { verdict: "hold", reason: "Czekamy na geodetę.", person: "", at: "2026-12-30" };

test("a house, a service building and a garden wait when every variant breaks a rule, the last saved first", async () => {
  await broken(NARROW, "detached-house");
  await broken(SERVICE, "small-service");
  await broken(RECT, "garden");
  const things = await asked();
  expect(things.map(({ plot }) => plot)).toEqual([RECT, SERVICE, NARROW]);
  for (const thing of things) {
    expect(thing).toMatchObject({ id: thing.plot, kind: "plot", many: 1, company: "", amount: "", action: "Popraw układ" });
    expect(Date.parse(thing.since)).toBeGreaterThan(Date.now() - 60_000);
  }
  expect(things[2]!.title).toBe("Złamane zasady: działka 4119.16/9");
  expect(things[2]!.detail).toContain("Wszystko mieści się na działce");
  const [, , english] = await asked("en");
  expect(english!.title).toBe("Broken rules: plot 4119.16/9");
  expect(english!.detail).toStartWith("The best variant “");
  expect(english!.detail).not.toMatch(/[ąćęłńóśźż]/i);
  expect(network).not.toHaveBeenCalled();
});

test("one variant without a broken rule is enough not to wait, also with rules to verify", async () => {
  const { variants } = await designed(NARROW, "detached-house");
  expect(await asked()).toEqual([]);
  await save(NARROW, { variants: [outside(variants[0]!), variants[1]!] });
  expect(await asked()).toEqual([]);
  await save(NARROW, { variants: variants.map(outside) });
  expect(await asked()).toHaveLength(1);
});

test("the variant with the fewest broken rules is named with their number, and of equal ones the first", async () => {
  const { variants } = await designed(NARROW, "detached-house");
  const few = outside(variants[1]!);
  const many = { ...few, layout: { ...few.layout, elements: few.layout.elements.map((e) => ({ ...e, x: e.x + 300, height: 40, storeys: e.storeys && 9 })) } };
  await save(NARROW, { variants: [many, few, few] });
  const [thing] = await asked();
  expect(thing!.variant).toBe(1);
  expect(thing!.detail).toContain(`„${few.layout.name}”`);
  await save(NARROW, { variants: [many] });
  const [worse] = await asked();
  expect(worse!.variant).toBe(0);
  const count = (one: WaitingPlot) => Number(/zasady: (\d+)/.exec(one.detail)?.[1] ?? 1);
  expect(count(worse!)).toBeGreaterThan(count(thing!));
});

test("a project without variants, without a skill, or of a house without limits does not wait", async () => {
  await save(NARROW, { brief: { buildingType: "dom", minArea: null, wishes: "" } });
  await save(RECT, { skillId: null, variants: [{ layout: layoutOf(goodElements()), corrections: 0, edited: false }] });
  await save(SERVICE, { skillId: "small-service", variants: [{ layout: layoutOf(goodElements()), corrections: 0, edited: false }] });
  expect(await asked()).toEqual([]);
});

test("limits of another zone do not make a project wait, but another broken rule does", async () => {
  const { variants, zoning: limits } = await designed(NARROW, "detached-house");
  const strict = { ...limits!, values: { ...limits!.values, maxCoverage: 1 } };
  expect(limits!.area).toBeString();
  await save(NARROW, { zoning: strict });
  const [own] = await asked();
  expect(own!.detail).toContain("Powierzchnia zabudowy");

  const old = { ...strict, area: `${strict.area}-old` };
  await save(NARROW, { zoning: old });
  expect(await asked()).toEqual([]);
  await save(NARROW, { zoning: old, variants: variants.map(outside) });
  const [other] = await asked();
  expect(other!.detail).toContain("Wszystko mieści się na działce");

  const { area: _, ...older } = strict;
  await save(NARROW, { zoning: older, variants });
  expect(await asked()).toHaveLength(1);
});

test("a site is listed once, under its main plot, and a decision for other plots lets it wait again", async () => {
  await send(site, { id: NARROW, plots: [NARROW, DEMO_BESIDE] });
  await broken(NARROW, "detached-house");
  const [thing, ...others] = await asked();
  expect(others).toEqual([]);
  expect(thing).toMatchObject({ plot: NARROW, title: "Złamane zasady: działki 16/9, 16/10" });
  await save(NARROW, { decision: { ...DECISION, plots: [NARROW, DEMO_BESIDE] } });
  expect(await asked()).toEqual([]);
  await send(site, { id: NARROW, plots: [NARROW] });
  expect(await asked()).toMatchObject([{ plot: NARROW, title: "Złamane zasady: działka 16/9" }]);
  await save(NARROW, { decision: DECISION });
  expect(await asked()).toEqual([]);
});

test("until every project is counted the answer says so and names nothing, and the next question goes on from there", async () => {
  await broken(NARROW, "detached-house");
  await broken(RECT, "garden");
  const check = spyOn(rules, "checkLayout");
  let now = 0;
  const clock = spyOn(performance, "now").mockImplementation(() => (now += 2_500));
  const ask = async () => { now = 0; return (await waiting(new Request("http://localhost/api/agent/waiting"))).json(); };
  try {
    expect(await ask()).toEqual({ things: [], counting: true });
    const before = check.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    expect(await ask()).toMatchObject({ things: [{ matters: [RECT] }, { matters: [NARROW] }], matters: 2 });
    expect(check.mock.calls.length).toBe(2 * before);
    expect(await asked()).toHaveLength(2);
    expect(check.mock.calls.length).toBe(2 * before);
  } finally { clock.mockRestore(); check.mockRestore(); }
});

test("a hundred projects are never told as fewer, and a few questions count them all", async () => {
  const { variants, zoning: limits } = await broken(NARROW, "detached-house");
  for (let i = 1; i < 100; i++) await holder.parcelStore!.change(OLA.id, `326201_1.9999.${i}`, () => ({ ...emptyProject(`326201_1.9999.${i}`, "detached-house"), plots: [NARROW], zoning: limits, variants }));
  let answer: { things: WaitingPlot[]; matters?: number; counting?: boolean };
  let questions = 0;
  do {
    answer = (await (await waiting(new Request("http://localhost/api/agent/waiting"))).json()) as typeof answer;
    questions++;
    if (answer.counting) expect(answer.things).toEqual([]);
  } while (answer.counting && questions < 20);
  expect([answer.matters, answer.things.length]).toEqual([100, 100]);
});

test("the number for the hub is of the same projects that the list shows as broken", async () => {
  await broken(NARROW, "detached-house");
  await broken(SERVICE, "small-service");
  await broken(RECT, "garden");
  await save(SERVICE, { decision: DECISION });
  await projects(new Request("http://localhost/api/projects"));
  await states(new Request("http://localhost/api/projects/states"));
  const list = (await (await projects(new Request("http://localhost/api/projects"))).json()) as { projects: ListedProject[] };
  const { things, matters } = (await (await waiting(new Request("http://localhost/api/agent/waiting"))).json()) as { things: WaitingPlot[]; matters: number };
  expect(list.projects.filter(isWaiting).map(({ id }) => id)).toEqual(things.map(({ plot }) => plot));
  expect(matters).toBe(2);
});

test("nobody sees a project of somebody else, and the question saves nothing", async () => {
  await broken(NARROW, "detached-house");
  signedInAs({ ...OLA, id: "ewa" });
  expect(await asked()).toEqual([]);
  expect(await holder.parcelStore!.get("ewa", NARROW)).toBeNull();
});

test("a plot without a saved file, alone or in a site, is left out and never fetched", async () => {
  const { variants, zoning: limits } = await broken(NARROW, "detached-house");
  const put = (parcelId: string, plots?: string[]) => holder.parcelStore!.change(OLA.id, parcelId, () => ({ ...emptyProject(parcelId, "detached-house"), zoning: limits, variants, ...(plots && { plots }) }));
  await put(UNSAVED);
  await put(RECT, [RECT, UNSAVED]);
  await put(SERVICE, [SERVICE, NARROW]);
  expect((await asked()).map(({ plot }) => plot)).toEqual([NARROW]);
  expect(network).not.toHaveBeenCalled();
});
