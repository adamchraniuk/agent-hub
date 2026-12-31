import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { GET as dxf } from "@/app/api/export/dxf/route";
import { GET as pdf } from "@/app/api/export/pdf/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { GET as drawing } from "@/app/api/drawing/route";
import { GET as orthophoto } from "@/app/api/orthophoto/route";
import { GET as parcel } from "@/app/api/parcel/route";
import { PUT as project } from "@/app/api/project/route";
import { POST as site } from "@/app/api/site/route";
import { POST as zoning } from "@/app/api/zoning/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { DEMO_BESIDE } from "../demo";
import type { Project } from "../project";
import type { ParcelCard } from "../types";
import type { SiteChange } from "./service";

const NARROW = "326201_1.4119.16/9";
const RECT = "326201_1.2010.9/36";
const BOTH = [NARROW, DEMO_BESIDE];
const holder = globalThis as { parcelStore?: unknown };
const model = process.env.MODEL;
const network = spyOn(globalThis, "fetch");
beforeAll(() => { signedInAs(OLA); process.env.MODEL = "fake:demo"; });
beforeEach(async () => {
  holder.parcelStore = await emptyStore();
  network.mockImplementation((async () => { throw new Error("no network in this test"); }) as unknown as typeof fetch);
});
afterAll(() => {
  delete holder.parcelStore;
  signedOut();
  network.mockRestore();
  if (model === undefined) delete process.env.MODEL;
  else process.env.MODEL = model;
});

const get = (route: (r: Request) => Promise<Response>, id: string) => route(new Request(`http://localhost/x?id=${encodeURIComponent(id)}`));
const send = (route: (r: Request) => Promise<Response>, body: unknown) => route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
type Answer = SiteChange & { card: ParcelCard; project: Project; error?: string };
const change = async (plots: string[], over: object = {}) => { const response = await send(site, { id: NARROW, plots, ...over }); return { status: response.status, ...((await response.json()) as Answer) }; };
const opened = async () => (await (await get(parcel, NARROW)).json()) as { card: ParcelCard; project: Project };

async function designed(): Promise<Project> {
  const read = (await (await send(zoning, { id: NARROW })).json()) as Project;
  await send(project, { id: NARROW, patch: { zoning: { ...read.zoning!, confirmed: true } } });
  return (await (await send(layouts, { id: NARROW })).json()) as Project;
}

test("a neighbour joins, and the project, the card, the photo and the plan are those of the site", async () => {
  const preview = await change(BOTH, { check: true });
  expect(preview).toMatchObject({ status: 200, outside: [], zone: null });
  expect((await opened()).project.plots).toBeUndefined();

  const done = await change(BOTH);
  expect(done.project.plots).toEqual(BOTH);
  const after = await opened();
  expect(after.project.plots).toEqual(BOTH);
  expect(after.card.measurements.area).toBeCloseTo(2077, 0);
  const alone = new Uint8Array(await (await get(orthophoto, NARROW)).arrayBuffer());
  expect((await get(drawing, NARROW)).status).toBe(200);
  await change([NARROW]);
  expect((await opened()).project.plots).toBeUndefined();
  expect(new Uint8Array(await (await get(orthophoto, NARROW)).arrayBuffer())).not.toEqual(alone);
});

test("the agent lays out the whole site, and the files name its plots", async () => {
  await change(BOTH);
  const done = await designed();
  expect(done.variants.map((v) => v.corrections)).toEqual([0, 1]);
  const file = await get(dxf, NARROW);
  expect(file.headers.get("content-disposition")).toContain("326201_1.4119.16-9+1-1.dxf");
  const lines = (await file.text()).split("\r\n");
  expect(lines).toContain("PARCEL_PARTS");
  expect(lines).toContain("16/10");
  expect((await get(pdf, NARROW)).status).toBe(200);
});

test("taking a plot out names what stays outside and removes nothing", async () => {
  await change(BOTH);
  const before = await designed();
  const preview = await change([NARROW], { check: true });
  expect(preview.outside).toContain("Dom");
  const after = await change([NARROW]);
  expect(after.project.variants).toEqual(before.variants);
  const back = await change(BOTH);
  expect(back.outside).toEqual([]);
});

test("refusals: the main plot, the same plot twice, too many, plots apart, an old version", async () => {
  expect(await change([DEMO_BESIDE, NARROW])).toMatchObject({ status: 409 });
  expect(await change([NARROW, NARROW])).toMatchObject({ status: 409 });
  expect(await change([NARROW, ...Array.from({ length: 6 }, (_, i) => `326201_1.4119.16/${i + 20}`)])).toMatchObject({ status: 409 });
  expect((await change([NARROW, RECT])).error).toContain("najwyżej 400 m");
  expect(await change([NARROW, "nonsense"])).toMatchObject({ status: 404 });
  await change(BOTH);
  expect(await change([NARROW], { version: "old" })).toMatchObject({ status: 412 });
  expect((await opened()).project.plots).toEqual(BOTH);
});

test("another plot of the site says that it is in it", async () => {
  await change(BOTH);
  const beside = (await (await get(parcel, DEMO_BESIDE)).json()) as { within: string[][] };
  expect(beside.within).toEqual([BOTH]);
  expect(((await (await get(parcel, NARROW)).json()) as { within: string[][] }).within).toEqual([]);
  signedInAs({ ...OLA, id: "ewa" });
  expect(((await (await get(parcel, DEMO_BESIDE)).json()) as { within: string[][] }).within).toEqual([]);
  signedInAs(OLA);
});

test("the browser cannot write the plots by itself", async () => {
  await send(project, { id: NARROW, patch: { plots: [NARROW, RECT], brief: { buildingType: "dom", minArea: null, wishes: "" } } });
  expect((await opened()).project.plots).toBeUndefined();
});

test("each zone of the site is read, and one confirmation covers them all", async () => {
  await change(BOTH);
  const typed = (await (await project(new Request("http://localhost/x", { method: "PUT", body: JSON.stringify({ id: NARROW, patch: { zoneSymbols: { [DEMO_BESIDE]: "5U" } } }), headers: { "Content-Type": "application/json" } }))).json()) as Project;
  expect(typed.zoneSymbols).toEqual({ [DEMO_BESIDE]: "5U" });
  const read = (await (await send(zoning, { id: NARROW })).json()) as Project;
  expect(read.zoning).toMatchObject({ origin: "local-plan", values: { maxCoverage: 15 } });
  expect(read.zoning!.others).toHaveLength(1);
  expect(read.zoning!.others![0]!.area).toEndWith("|0770|5U");

  await send(project, { id: NARROW, patch: { zoning: { ...read.zoning!, confirmed: true } } });
  const alone = await change([NARROW], { check: true });
  expect(alone.zone).toEqual({ before: "plan 0770, strefa 3MNW; plan 0770, strefa 5U", after: "plan 0770, strefa 3MNW" });
  const { project: left } = await change([NARROW]);
  expect(left.zoning).toMatchObject({ confirmed: false, values: { maxCoverage: 15 } });
  expect((await change(BOTH)).project.zoning!.others![0]!.zoning.values).toEqual(read.zoning!.others![0]!.zoning.values);
});
