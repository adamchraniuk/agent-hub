import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { type Database, json } from "database";
import { testDatabase } from "database/testing";
import { POST as layouts } from "@/app/api/layouts/route";
import { PUT as change } from "@/app/api/project/route";
import { POST as revise } from "@/app/api/revise/route";
import * as fake from "@/testing/fakeModel";
import { madePiece } from "@/testing/madePieces";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import type { Piece } from "../garden/pieces/piece";
import type { Project } from "../project";
import type { LayoutElement } from "../types";
import { openParcelDatabase, projectStore } from "./store";

const holder = globalThis as { parcelStore?: unknown };
const before = process.env.MODEL;
const PLOT = "326201_1.2010.9/36";
const agent = spyOn(fake, "fakeCall");
let db: Database;
let prompts: string[] = [];

const PIECES: Piece[] = [
  madePiece("dining-oval", "dining", 2.4, 1.9, 0.9, { materials: ["wood", "metal"] }), madePiece("dining-black", "dining", 2.2, 1.8, 0.85, { style: "modern" }),
  madePiece("bench-oak", "bench", 1.5, 0.6, 0.85), madePiece("bench-loft", "bench", 1.4, 0.5, 0.8, { style: "industrial" }),
  madePiece("firepit-ring", "firepit", 1, 1, 0.4, { style: "rustic", round: true, materials: ["stone"] }), madePiece("shed-small", "shed", 2, 1.5, 2.2), madePiece("swing-kids", "swing", 2.6, 1.8, 2, { style: "children" }),
];

beforeAll(async () => {
  signedInAs(OLA);
  process.env.MODEL = "fake:demo";
  db = openParcelDatabase(await testDatabase());
  holder.parcelStore = projectStore(db);
  await db.run("TRUNCATE pieces");
  for (const [i, p] of PIECES.entries())
    await db.run("INSERT INTO pieces VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)", [i, p.id, p.set, p.name.pl, p.name.en, p.style, json(p.materials), p.width, p.depth, p.height, p.round ?? false, p.build, json(p.settings), p.description]);
});
beforeEach(async () => { prompts = []; await db.run("TRUNCATE projects"); });
afterAll(async () => {
  agent.mockRestore();
  delete holder.parcelStore;
  signedOut();
  if (before === undefined) delete process.env.MODEL;
  else process.env.MODEL = before;
  await db.close();
});

const post = async (route: (r: Request) => Promise<Response>, body: object) => {
  const answer = (await (await route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", "Accept-Language": "pl" } }))).json()) as Project & { error?: string };
  expect(answer.error).toBeUndefined();
  return answer;
};
const thing = (over: object) => ({ shape: "rectangle", x: null, y: null, width: null, depth: null, rotation: null, points: null, curved: null, existing: null, height: null, spaces: null, item: null, piece: null, plants: null, ...over });
const terrace = thing({ id: "terrace", kind: "terrace", label: "Taras", x: 24, y: 17, width: 4, depth: 4 });
const bed = thing({ id: "bed", kind: "bed", label: "Rabata", x: 31, y: 17, width: 5, depth: 4, plants: [{ species: "rose", variety: null, count: 22, spread: null, height: null }] });
const table = (over: object = {}) => thing({ id: "table", kind: "furniture", label: "Stół", x: 24, y: 17, piece: "dining-oval", ...over });
const answer = (...elements: object[]) => ({ rationale: "Prosty ogród.", language: "pl", ground: null, safeFor: [], wanted: [], takenOut: null, missing: [], elements: [terrace, bed, ...elements] });

function answers(...all: object[]) {
  const given = new Map<string, number>();
  agent.mockImplementation((async ({ prompt, schema }: Parameters<typeof fake.fakeCall>[0]) => {
    prompts.push(prompt);
    const variant = /^Variant: (.*)$/m.exec(prompt)?.[1] ?? "";
    const n = given.get(variant) ?? 0;
    given.set(variant, n + 1);
    return { value: schema.parse(all[Math.min(n, all.length - 1)]), usage: { input: 1, output: 1 } };
  }) as typeof fake.fakeCall);
}
const design = async () => { await post(change, { id: PLOT, patch: { skillId: "garden" } }); return (await post(layouts, { id: PLOT })).variants[0]!; };
const saved = (...elements: Partial<LayoutElement>[]) => post(change, { id: PLOT, patch: { skillId: "garden", variants: [{ corrections: 0, edited: false, layout: { name: "Wypoczynek", priority: "", rationale: "", elements: [
  { id: "terrace", kind: "terrace", label: "Taras", x: 24, y: 17, width: 4, depth: 4, rotation: 0 },
  { id: "bed", kind: "bed", label: "Rabata", x: 31, y: 17, width: 5, depth: 4, rotation: 0, plants: [{ species: "rose", name: "Róża okrywowa", count: 22, spread: 0.8, height: 0.8 }] }, ...elements] } }] } });
const revised = async (request: string) => (await post(revise, { id: PLOT, variant: 0, request })).variants[0]!;
const back = () => prompts.filter((p) => p.includes("It breaks these rules"));
const found = (elements: LayoutElement[], id: string) => elements.find((e) => e.id === id);

describe("the agent", () => {
  test("gets one short line for each Piece, under its Set and style", async () => {
    answers(answer(table()));
    await design();
    expect(prompts[0]).toContain("dining, classic:\ndining-oval 2.4x1.9x0.9 wood+metal\n\ndining, modern:\ndining-black 2.2x1.8x0.85 wood\n");
  });

  test("sees which gazebo is full, and hears about furniture under it", async () => {
    await db.run("INSERT INTO pieces VALUES (90, 'gazebo-own-table', 'gazebo', 'Altana ze stołem', 'Gazebo with a table', 'classic', '[\"wood\"]', 4, 4, 3, false, 'x', '{}', 'x', '{\"full\":true}')");
    try {
      const gazebo = thing({ id: "gazebo", kind: "gazebo", label: "Altana", x: 24, y: 17, piece: "gazebo-own-table" });
      answers(answer(gazebo, table()), answer(table()));
      const { layout } = await design();
      expect(prompts[0]).toContain("gazebo-own-table 4x4x3 wood full\n");
      expect(back()[0]).toContain("Altana ma już własne wyposażenie");
      expect(found(layout.elements, "gazebo")).toBeUndefined();
    } finally { await db.run("DELETE FROM pieces WHERE id = 'gazebo-own-table'"); }
  });

  test("chooses by id, and code writes the size, the height, the kind of thing and the circle", async () => {
    answers(answer(table({ width: 9, depth: 9, height: 3, item: "bench", rotation: 30 }), thing({ id: "fire", kind: "furniture", label: "Palenisko", x: 24, y: 29, piece: "firepit-ring" })));
    const { layout, corrections } = await design();
    expect(corrections).toBe(0);
    expect(found(layout.elements, "table")).toEqual({ id: "table", kind: "furniture", item: "dining", label: "Stół", x: 24, y: 17, rotation: 30, piece: "dining-oval", width: 2.4, depth: 1.9, height: 0.9 });
    expect(found(layout.elements, "fire")).toMatchObject({ item: "firepit", width: 1, depth: 1, height: 0.4, round: true });
  });

  test("hears about an id that is not in the list, and it never gets into the garden", async () => {
    answers(answer(table({ piece: "dining-gold", width: 2.4, depth: 2, item: "dining" })));
    const { layout, corrections } = await design();
    expect(corrections).toBe(3);
    expect(back()[0]).toMatch(/- table: .*dining-gold.*not in the list/);
    expect(found(layout.elements, "table")).toMatchObject({ item: "dining", width: 2.4, depth: 2 });
    expect(found(layout.elements, "table")!.piece).toBeUndefined();
  });

  test("hears about a Piece of another kind than the element", async () => {
    answers(answer(thing({ id: "shed", kind: "shed", label: "Domek", x: 24, y: 29, piece: "bench-oak" })), answer(table(), thing({ id: "shed", kind: "shed", label: "Domek", x: 24, y: 29, piece: "shed-small" })));
    const { layout, corrections } = await design();
    expect(corrections).toBe(1);
    expect(back()[0]).toMatch(/- shed: .*bench-oak/);
    expect(found(layout.elements, "shed")).toMatchObject({ kind: "shed", piece: "shed-small", width: 2, depth: 1.5, height: 2.2 });
  });

  test("hears about a mix of styles, but things for children may be of their own", async () => {
    const bench = (piece: string) => thing({ id: "bench", kind: "furniture", label: "Ławka", x: 24, y: 27, piece });
    const fire = thing({ id: "fire", kind: "furniture", label: "Palenisko", x: 29, y: 29, piece: "firepit-ring" });
    const swing = thing({ id: "swing", kind: "furniture", label: "Huśtawka", x: 24, y: 31, piece: "swing-kids" });
    answers(answer(table(), bench("bench-loft"), fire, swing), answer(table(), bench("bench-oak"), fire, swing));
    const { layout } = await design();
    expect(back()[0]).toMatch(/\[style\].*classic.*industrial.*rustic/);
    expect(back().filter((p) => p.includes("[style]"))).toHaveLength(2);
    expect(found(layout.elements, "bench")!.piece).toBe("bench-oak");
  });
});

describe("a change of a saved garden", () => {
  const own = { id: "table", kind: "furniture", item: "dining", label: "Stół", x: 24, y: 17, rotation: 0 } as const;

  test("keeps the size that a person gave to a Piece, until the Piece is another one", async () => {
    await saved({ ...own, piece: "dining-oval", width: 3, depth: 1.9, height: 0.9 });
    answers(answer(table({ width: 3, depth: 1.9 })));
    expect(found((await revised("Więcej róż")).layout.elements, "table")).toMatchObject({ piece: "dining-oval", width: 3 });
    expect(prompts[0]).toMatch(/"id":"table".*"piece":"dining-oval"/);
    answers(answer(table({ width: 3, depth: 1.9, piece: "dining-black" })));
    expect(found((await revised("Nowoczesny stół")).layout.elements, "table")).toMatchObject({ piece: "dining-black", width: 2.2, height: 0.85 });
  });

  test("leaves things without a Piece as they are", async () => {
    await saved({ ...own, width: 3, depth: 2.6, height: 0.75 });
    answers(answer(table({ piece: null, item: "dining", width: 3, depth: 2.6, height: 0.75, rotation: 0 })));
    const { layout, corrections } = await revised("Więcej róż");
    expect(corrections).toBe(0);
    expect(found(layout.elements, "table")).toEqual({ ...own, width: 3, depth: 2.6, height: 0.75 });
  });
});
