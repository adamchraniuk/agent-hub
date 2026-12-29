import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { GET as dxf } from "@/app/api/export/dxf/route";
import { GET as pdf } from "@/app/api/export/pdf/route";
import { POST as layouts } from "@/app/api/layouts/route";
import { GET as parcel } from "@/app/api/parcel/route";
import { PUT as project } from "@/app/api/project/route";
import { POST as revise } from "@/app/api/revise/route";
import { POST as suggest } from "@/app/api/suggest/route";
import { POST as zoning } from "@/app/api/zoning/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { DEMO_PARCELS } from "../demo";
import type { Project } from "../project";
import { modelStatus } from "./service";
import { emptyStore } from "@/testing/store";

const holder = globalThis as { parcelStore?: unknown };
const before = process.env.MODEL;
beforeAll(async () => {
  signedInAs(OLA);
  holder.parcelStore = await emptyStore();
  process.env.MODEL = "fake:demo";
});
afterAll(() => {
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL;
  else process.env.MODEL = before;
});

const get = (route: (r: Request) => Promise<Response>, id: string, extra = "") => route(new Request(`http://localhost/x?id=${encodeURIComponent(id)}${extra}`));
const send = (route: (r: Request) => Promise<Response>, body: unknown, type = "application/json") =>
  route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": type } }));
const RECT = "206101_1.0013.366/46";
const NARROW = "206101_1.0002.506/19";

async function prepare(id: string): Promise<Project> {
  const read = (await (await send(zoning, { id })).json()) as Project;
  const values = { ...read.zoning!.values, parkingPerDwelling: read.zoning!.values.parkingPerDwelling ?? 1 };
  return (await (await send(project, { id, patch: { zoning: { ...read.zoning!, values, confirmed: true } } })).json()) as Project;
}

describe("the whole path for every demo parcel", () => {
  for (const { id, skill } of DEMO_PARCELS)
    test(id, async () => {
      expect((await get(parcel, id)).status).toBe(200);
      const ready = await prepare(id);
      expect(ready.skillId).toBe(skill);
      const done = (await (await send(layouts, { id })).json()) as Project;
      expect(done.variants.map((v) => v.corrections)).toEqual([0, 1]);

      const file = await get(dxf, id, "&variant=1");
      const lines = (await file.text()).trimEnd().split("\r\n");
      expect(lines.length % 2).toBe(0);
      expect(lines.every((l) => /^[\x20-\x7e]*$/.test(l))).toBe(true);
      expect(lines.at(-1)).toBe("EOF");
      for (const layer of ["PARCEL", "BUILDING", "DIMENSIONS"]) expect(lines).toContain(layer);

      const document = new Uint8Array(await (await get(pdf, id)).arrayBuffer());
      expect(new TextDecoder().decode(document.slice(0, 5))).toBe("%PDF-");
      expect(document.length).toBeGreaterThan(10_000);
    });
});

describe("refusals", () => {
  test("layouts need confirmed zoning", async () => {
    await send(zoning, { id: RECT });
    const response = await send(layouts, { id: RECT });
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: string }).error).toContain("zatwierdź");
  });
  test("a zone that excludes the skill", async () => {
    await prepare(NARROW);
    await send(project, { id: NARROW, patch: { skillId: "small-service" } });
    const response = await send(layouts, { id: NARROW });
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: string }).error).toContain("1.8MN");
  });
  test("identifiers that are not whole and paths", async () => {
    for (const id of ["146501_1.1", "784", "../../etc/passwd", ""]) expect((await get(parcel, id)).status).toBe(404);
  });
  test("a body that is not JSON", async () => expect((await send(layouts, { id: RECT }, "text/plain")).status).toBe(400));
  test("a task is closed only with a result, a decision only with a reason", async () => {
    const task = { id: "t", title: "Sprawdź zjazd", person: "Anna", due: "", about: "access", done: true, result: "" };
    expect((await send(project, { id: RECT, patch: { tasks: [task] } })).status).toBe(400);
    expect((await send(project, { id: RECT, patch: { tasks: [{ ...task, result: "Zjazd możliwy" }] } })).status).toBe(200);
    expect((await send(project, { id: RECT, patch: { decision: { verdict: "hold", reason: " ", person: "Anna", at: "" } } })).status).toBe(400);
  });
});

test("a change in words replaces only the chosen variant", async () => {
  await prepare(RECT);
  const first = (await (await send(layouts, { id: RECT })).json()) as Project;
  const changed = (await (await send(revise, { id: RECT, variant: 1, request: "mniejszy taras" })).json()) as Project;
  expect(changed.variants[0]).toEqual(first.variants[0]!);
  expect(changed.variants[1]!.layout.elements.some((e) => e.label.includes("mniejszy"))).toBe(true);
});

test("changes by hand can be sent without words, an unchanged layout cannot", async () => {
  await prepare(RECT);
  const first = (await (await send(layouts, { id: RECT })).json()) as Project;
  expect((await send(revise, { id: RECT, variant: 0, request: "" })).status).toBe(409);
  const variants = first.variants.map((v, i) => (i ? v : { ...v, edited: true, base: v.layout.elements, layout: { ...v.layout, elements: v.layout.elements.filter((e) => e.kind !== "terrace") } }));
  await send(project, { id: RECT, patch: { variants } });
  const response = await send(revise, { id: RECT, variant: 0, request: "" });
  expect(response.status).toBe(200);
  expect(((await response.json()) as Project).variants[0]!.base).toBeUndefined();
});

test("the suggested skill comes from the brief", async () => {
  await send(project, { id: RECT, patch: { brief: { buildingType: "bliźniak", minArea: null, wishes: "" } } });
  expect(((await (await send(suggest, { id: RECT })).json()) as Project).skillId).toBe("semi-detached-house");
});

test("without a key the reading fails with an explanation", async () => {
  process.env.MODEL = "google:gemini-4-neon";
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const response = await send(zoning, { id: RECT });
  expect(modelStatus()).toMatchObject({ ready: false });
  expect(response.status).toBe(503);
  process.env.MODEL = "fake:demo";
  if (key) process.env.GOOGLE_GENERATIVE_AI_API_KEY = key;
});
