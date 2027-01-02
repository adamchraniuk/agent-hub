import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { GET as waiting } from "@/app/api/agent/waiting/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { PUT as project } from "@/app/api/project/route";
import { GET as list } from "@/app/api/projects/route";
import { GET as states } from "@/app/api/projects/states/route";
import { POST as site } from "@/app/api/site/route";
import { POST as zoning } from "@/app/api/zoning/route";
import { goodElements, layoutOf } from "@/testing/cards";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { DEMO_BESIDE } from "../demo";
import { area } from "../geo/polygon";
import { simplified } from "../geo/simplified";
import { emptyProject, type Project, type Variant } from "../project";
import type { CountedStates, ListedProject } from "../projectList";
import * as rules from "../rules/check";
import type { ProjectStore } from "./store";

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

const send = async (route: (r: Request) => Promise<Response>, body: unknown, method = "POST", expected = 200) => {
  const response = await route(new Request("http://localhost/x", { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
  const answer = (await response.json()) as Project;
  expect([response.status, answer]).toEqual([expected, answer]);
  return answer;
};
const save = async (id: string, patch: object) => {
  const saved = await send(project, { id, patch }, "PUT");
  await Bun.sleep(2);
  return saved;
};
const read = async <T>(route: (r: Request) => Promise<Response>, signal?: AbortSignal): Promise<T> => {
  const response = await route(new Request("http://localhost/x", { signal }));
  expect(response.status).toBe(200);
  return (await response.json()) as T;
};
const listed = async () => (await read<{ projects: ListedProject[] }>(list)).projects;
const counted = (signal?: AbortSignal) => read<CountedStates>(states, signal);
const waits = async () => (await read<{ things: { plot: string; variant: number }[] }>(waiting)).things;
async function designed(id: string, skillId: string): Promise<Project> {
  await save(id, { skillId });
  const limits = await send(zoning, { id });
  await save(id, { zoning: { ...limits.zoning!, confirmed: true } });
  return send(layouts, { id });
}
const outside = (variant: Variant): Variant => ({ ...variant, layout: { ...variant.layout, elements: variant.layout.elements.map((e, i) => (i ? e : { ...e, x: e.x + 300 })) } });
const TASK = { id: "t", title: "Zmierzyć spadek", person: "", due: "2027-01-05", about: "", done: false, result: "" };
const DECISION = { verdict: "hold", reason: "Czekamy na geodetę.", person: "", at: "2026-12-30" };

test("every project is listed, the last saved first, also without a layout and without saved data of the plot", async () => {
  await designed(NARROW, "detached-house");
  await save(RECT, { tasks: [TASK] });
  await holder.parcelStore!.change(OLA.id, UNSAVED, () => ({ ...emptyProject(UNSAVED, null), tasks: [] }));
  const [unsaved, empty, house, ...more] = await listed();
  expect(more).toEqual([]);
  expect(unsaved).toMatchObject({ id: UNSAVED, ground: null, area: null, commune: "", state: { kind: "empty" }, shapes: [] });
  expect(empty).toMatchObject({ id: RECT, plots: [RECT], name: "", state: { kind: "empty" }, tasks: [TASK] });
  expect(empty!.area).toBeCloseTo(2389.8, 0);
  expect(empty!.commune).not.toBe("");
  expect(house).toMatchObject({ id: NARROW, state: { kind: "counting" }, variant: 0 });
  expect(house!.shapes.length).toBeGreaterThan(2);
  expect(network).not.toHaveBeenCalled();
});

test("the states agree with what waits on the desk, and a counted one comes with the list", async () => {
  const { variants } = await designed(NARROW, "detached-house");
  const few = outside(variants[1]!);
  const many = { ...few, layout: { ...few.layout, elements: few.layout.elements.map((e) => ({ ...e, x: e.x + 300 })) } };
  await save(NARROW, { variants: [many, few] });
  const kept = await designed(RECT, "garden");
  await save(RECT, { variants: [outside(kept.variants[0]!), kept.variants[1]!] });
  expect((await listed()).map((p) => p.state.kind)).toEqual(["counting", "counting"]);

  const { states: made, left } = await counted();
  expect(left).toBe(0);
  const [garden, house] = made;
  expect(garden).toMatchObject({ id: RECT, state: { kind: "kept" }, variant: 1 });
  expect(house).toMatchObject({ id: NARROW, state: { kind: "broken", rule: "Wszystko mieści się na działce" }, variant: 1 });
  expect(await waits()).toMatchObject([{ plot: NARROW, variant: 1 }]);
  const after = await listed();
  expect(after.map(({ state, variant }) => ({ state, variant }))).toEqual(made.map(({ state, variant }) => ({ state, variant })));
  expect(after.map((p) => p.shapes)).toEqual(made.map((p) => p.shapes!));
  const state = after[1]!.state;
  if (state.kind !== "broken") throw new Error("The house should break a rule.");
  expect(state.marked).toHaveLength(1);
  expect(after[1]!.shapes[state.marked[0]!]!.ring.some(([x]) => x > 200)).toBe(true);
});

test("a change of the project takes its state away at once", async () => {
  const { variants } = await designed(NARROW, "detached-house");
  const before = (await counted()).states[0]!;
  expect(before.state.kind).toBe("kept");
  const saved = await save(NARROW, { variants: variants.map(outside) });
  expect(saved.version).not.toBe(before.version);
  expect((await listed())[0]).toMatchObject({ version: saved.version!, state: { kind: "counting" } });
  expect((await counted()).states[0]).toMatchObject({ version: saved.version!, state: { kind: "broken" } });
});

test("the decided variant is shown, and a decision for other plots does not count", async () => {
  await send(site, { id: NARROW, plots: [NARROW, DEMO_BESIDE] });
  const { variants } = await designed(NARROW, "detached-house");
  await save(NARROW, { decision: { ...DECISION, variant: variants[1]!.layout.name, plots: [NARROW, DEMO_BESIDE] } });
  const [decided] = await listed();
  expect(decided).toMatchObject({ plots: [NARROW, DEMO_BESIDE], variant: 1, state: { kind: "decided", verdict: "hold" } });
  expect(decided!.ground!.parts).toHaveLength(2);
  expect((await counted()).states).toEqual([]);
  await send(site, { id: NARROW, plots: [NARROW] });
  expect((await listed())[0]!.state.kind).toBe("counting");
  await save(NARROW, { decision: DECISION });
  expect((await listed())[0]).toMatchObject({ variant: 0, state: { kind: "decided" } });
});

test("without a skill or limits the rules are not checked, and that is not called kept", async () => {
  await save(RECT, { skillId: null, variants: [{ layout: layoutOf(goodElements()), corrections: 0, edited: false }] });
  await save(SERVICE, { skillId: "small-service", variants: [{ layout: layoutOf(goodElements()), corrections: 0, edited: false }] });
  expect((await listed()).map((p) => p.state.kind)).toEqual(["unchecked", "unchecked"]);
  expect((await counted()).left).toBe(0);
});

test("counting stops after its time and goes on with the next question, and stops when nobody waits for it", async () => {
  await designed(NARROW, "detached-house");
  await designed(RECT, "garden");
  await designed(SERVICE, "small-service");
  const check = spyOn(rules, "checkLayout");
  let now = 0;
  const clock = spyOn(performance, "now").mockImplementation(() => (now += 400));
  try {
    const gone = new AbortController();
    gone.abort();
    await states(new Request("http://localhost/x", { signal: gone.signal }));
    expect(check).not.toHaveBeenCalled();
    const left: number[] = [];
    for (let i = 0; i < 4; i++) left.push((await counted()).left);
    expect(left[0]).toBeGreaterThan(0);
    expect(left.at(-1)).toBe(0);
    expect(left).toEqual(left.toSorted((a, b) => b - a));
    const calls = check.mock.calls.length;
    await counted();
    expect(check.mock.calls.length).toBe(calls);
  } finally {
    clock.mockRestore();
    check.mockRestore();
  }
});

test("another person's request gets in between two counted projects", async () => {
  for (const [id, skill] of [[NARROW, "detached-house"], [RECT, "garden"], [SERVICE, "small-service"]] as const) await designed(id, skill);
  let turns = 0;
  let on = true;
  const other = () => { if (on) { turns++; setImmediate(other); } };
  other();
  try {
    expect((await counted()).states).toHaveLength(3);
  } finally { on = false; }
  expect(turns).toBeGreaterThanOrEqual(3);
});

test("a name is kept with the project, and only its owner sees and changes it", async () => {
  await save(NARROW, { brief: { buildingType: "dom", minArea: null, wishes: "" } });
  expect((await listed())[0]!.name).toBe("");
  await save(NARROW, { name: "  Dom dla rodziców " });
  const [mine] = await listed();
  expect(mine!.name).toBe("Dom dla rodziców");
  await send(project, { id: NARROW, patch: { name: "x".repeat(81) } }, "PUT", 400);
  await send(project, { id: NARROW, patch: { name: "Stara karta" }, version: "older" }, "PUT", 412);

  signedInAs({ ...OLA, id: "jan", name: "Jan" });
  expect(await listed()).toEqual([]);
  await save(NARROW, { name: "Jana" });
  signedInAs(OLA);
  expect((await listed()).map((p) => p.name)).toEqual(["Dom dla rodziców"]);
  await save(NARROW, { name: "" });
  expect((await listed())[0]!.name).toBe("");
});

test("an outline keeps its shape with fewer corners", () => {
  const circle = Array.from({ length: 200 }, (_, i): [number, number] => [30 * Math.cos((i * Math.PI) / 100), 30 * Math.sin((i * Math.PI) / 100)]);
  const light = simplified(circle, 0.2);
  expect(light.length).toBeLessThan(40);
  expect(Math.abs(area([light]) - area([circle])) / area([circle])).toBeLessThan(0.02);
  const square: [number, number][] = [[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]];
  expect(simplified(square, 0.2)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
});
