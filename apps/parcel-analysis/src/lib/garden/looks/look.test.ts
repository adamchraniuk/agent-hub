import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { emptyStore } from "@/testing/store";
import { knownSpecies, showSpecies, type Species, speciesById } from "../catalogue";
import { grownPart, lookOf } from "../growth";
import { type Asked, buildLook, SEASON_STATES, seasonAt } from "./look";
import { type Setting, SHAPES, type ShapeId } from "./settings";

beforeAll(async () => showSpecies(await (await emptyStore()).species.all()));
afterAll(() => showSpecies(null));

const SIX = ["miscanthus", "rose", "birch", "lavender", "hydrangea", "hosta"];
const PERENNIALS = ["reed-grass", "fountain-grass", "blue-fescue", "coneflower", "catmint", "sedum", "sage", "rudbeckia", "daylily", "peony", "aster", "cranesbill", "fern", "astilbe", "heuchera", "bergenia", "periwinkle"];
const AGES = [0, 1, 12, 20];
const of = (s: Species, more: Partial<Asked> = {}): Asked => ({ species: s, form: s.form, spread: s.spread, height: s.height, state: "leaves", years: 20, ...more });

function measured(asked: Asked) {
  const { geometry, triangles, approximate } = buildLook(asked);
  const at = geometry.getAttribute("position");
  let [across, up, low] = [0, 0, 0];
  for (let i = 0; i < at.count; i++) { across = Math.max(across, 2 * Math.hypot(at.getX(i), at.getZ(i))); up = Math.max(up, at.getY(i)); low = Math.min(low, at.getY(i)); }
  expect(at.count).toBe(triangles * 3);
  for (const name of ["position", "normal", "color", "uv"]) expect([...geometry.getAttribute(name).array].every(Number.isFinite)).toBe(true);
  return { across, up, low, triangles, approximate };
}
const most = (s: Species) => (s.form === "tree" ? 4000 : s.look?.shape === "round-heads" ? 1300 : 800);

test("every species has the right size in every season state and age, keeps to the budget, and only a perennial in winter is gone", () => {
  for (const s of knownSpecies()) for (const years of AGES) for (const state of SEASON_STATES) {
    const seen = measured(of(s, { state, years }));
    const what = `${s.id} ${state} ${years}`;
    const gone = state === "winter" && s.form === "perennial" && !s.evergreen;
    expect([what, seen.triangles > 0]).toEqual([what, !gone]);
    if (gone) continue;
    const part = grownPart(s.form, years);
    expect([what, seen.triangles <= most(s), seen.low >= 0, seen.across <= s.spread * part * 1.1, seen.up <= s.height * part * 1.1]).toEqual([what, true, true, true, true]);
    if (state === (s.bloom ? "bloom" : "leaves")) expect([what, seen.across >= s.spread * part * 0.8, seen.up >= s.height * part * 0.85]).toEqual([what, true, true]);
  }
});

test("a grown tree has enough triangles to look like one", () => {
  for (const s of knownSpecies().filter((x) => x.form === "tree")) expect([s.id, measured(of(s)).triangles >= 2000]).toEqual([s.id, true]);
});

test("the species of the sample and all perennials and grasses have a look of their own, the others an approximate one", () => {
  expect(knownSpecies().filter((s) => !measured(of(s)).approximate).map((s) => s.id).toSorted()).toEqual([...SIX, ...PERENNIALS].toSorted());
});

test("400 plants of a mixed garden stay under 300,000 triangles", () => {
  const plants = knownSpecies().filter((s) => s.form !== "tree");
  const mean = (all: Species[]) => all.reduce((sum, s) => sum + measured(of(s, { state: "bloom" })).triangles, 0) / all.length;
  expect(390 * mean(plants) + 10 * mean(knownSpecies().filter((s) => s.form === "tree"))).toBeLessThan(300_000);
  const sample = { miscanthus: 34, hydrangea: 44, rose: 78, hosta: 84, lavender: 155, birch: 5 };
  expect(Object.entries(sample).reduce((sum, [id, count]) => sum + count * mean([speciesById(id)!]), 0)).toBeLessThan(300_000);
});

test("trees and shrubs get denser with age", () => {
  for (const id of ["birch", "rose", "hydrangea", "maple", "lilac"]) {
    const [young, grown] = [1, 20].map((years) => measured(of(speciesById(id)!, { years })).triangles);
    expect([id, young! < grown! * 0.8]).toEqual([id, true]);
  }
});

test("a perennial or a grass shows enough to be recognised and stays light", () => {
  for (const id of PERENNIALS) for (const state of SEASON_STATES) {
    const s = speciesById(id)!;
    const { triangles } = measured(of(s, { state }));
    const least = state === "winter" ? (s.evergreen || s.form === "grass" ? 100 : 0) : 100;
    expect([id, state, triangles >= least, triangles <= 650]).toEqual([id, state, true, true]);
  }
});

test("an evergreen species with an autumn colour keeps a part of it through the winter", () => {
  const s = speciesById("bergenia")!;
  const red = (more: Partial<Asked>) => {
    const { geometry } = buildLook(of(s, more));
    const c = geometry.getAttribute("color");
    let [r, g] = [0, 0];
    for (let i = 0; i < c.count; i++) { r += c.getX(i); g += c.getY(i); }
    return r / g;
  };
  const [summer, january, november] = [red({}), red({ state: "winter" }), red({ state: "winter", time: "late" })];
  expect(january).toBeGreaterThan(summer * 1.5);
  expect(november).toBeGreaterThan(january);
});

test("a species with red leaves is not greener in spring", () => {
  const s = speciesById("heuchera")!;
  const first = (time?: "early") => { const c = buildLook(of(s, { time })).geometry.getAttribute("color"); return c.getY(0) / c.getX(0); };
  expect(first("early")).toBeCloseTo(first(), 5);
});

test("a plant keeps its own saved size, also when its species is unknown", () => {
  for (const species of [speciesById("rose"), null]) {
    const seen = measured({ species, form: "shrub", spread: 1.6, height: 0.5, state: "leaves", years: 20 });
    expect(seen.approximate).toBe(!species);
    expect(seen.across).toBeWithin(1.3, 1.76);
    expect(seen.up).toBeWithin(0.35, 0.56);
  }
});

test("a hydrangea keeps its dry heads in winter, and a setting takes them away", () => {
  const s = speciesById("hydrangea")!;
  const winter = (dryHeads: boolean) => measured(of({ ...s, look: { shape: "round-heads", settings: { ...s.look!.settings, dryHeads } } }, { state: "winter" })).triangles;
  expect(winter(true)).toBeGreaterThan(winter(false) * 1.5);
});

describe("settings", () => {
  const edges = (s: Setting) => (s.kind === "number" ? [s.min, s.max] : s.kind === "yes-no" ? [false, true] : ["#000000", "#ffffff"]);
  const formOfShape: Record<ShapeId, string> = {
    tuft: "miscanthus", "leafy-bush": "rose", "round-heads": "hydrangea", spikes: "lavender", rosette: "hosta", "hanging-crown": "birch",
    daisy: "coneflower", "flat-heads": "sedum", "strap-leaves": "daylily", "lobed-mound": "cranesbill", fern: "fern", "ground-cover": "periwinkle",
  };

  test("each one may stand at either end of its limits, alone and together with the others", () => {
    for (const [shape, { settings }] of Object.entries(SHAPES) as [ShapeId, { settings: Record<string, Setting> }][]) {
      const s = speciesById(formOfShape[shape])!;
      const all = (end: 0 | 1) => Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, edges(v)[end]!]));
      const tries = [all(0), all(1), ...Object.entries(settings).flatMap(([k, v]) => edges(v).map((x) => ({ [k]: x })))];
      for (const values of tries) for (const state of ["bloom", "winter"] as const) {
        const asked = of({ ...s, look: { shape, settings: values } }, { state });
        const seen = measured(asked);
        const what = `${shape} ${JSON.stringify(values)} ${state}`;
        expect([what, seen.approximate, seen.triangles <= most({ ...s, look: { shape, settings: {} } }), seen.across <= s.spread * 1.1, seen.up <= s.height * 1.1]).toEqual([what, false, true, true, true]);
      }
    }
  });

  test("a bad value in the database gives the approximate look", () => {
    const s = speciesById("miscanthus")!;
    const bad: unknown[] = [
      "tuft", 7, [], {}, { shape: "tuft" }, { shape: "unknown", settings: {} }, { shape: "constructor", settings: {} }, { shape: "tuft", settings: [] },
      ...[1e9, -1, 40.5, "40", null, true, Number.NaN].map((blades) => ({ shape: "tuft", settings: { blades } })),
      { shape: "hanging-crown", settings: { bark: "white" } }, { shape: "hanging-crown", settings: { marks: "yes" } },
    ];
    for (const look of bad) expect([look, measured(of({ ...s, look: look as Species["look"] })).approximate]).toEqual([look, true]);
    expect(measured(of({ ...s, look: { shape: "tuft", settings: {} } })).approximate).toBe(false);
  });

  test("bad colours of a species do not break its look", () => {
    const s = speciesById("rose")!;
    expect(measured(of({ ...s, leaf: "green-ish", autumn: "", bloom: [6, 9, "?"] }, { state: "bloom" })).triangles).toBeGreaterThan(0);
  });
});

describe("the season state of a month", () => {
  test("goes through the year", () => {
    const year = (id: string) => Array.from({ length: 12 }, (_, i) => seasonAt(speciesById(id)!.name.pl, i + 1, speciesById(id)!.form).state);
    const [w, l, b, a] = ["winter", "leaves", "bloom", "autumn"] as const;
    expect(year("hydrangea")).toEqual([w, w, w, w, l, b, b, b, b, a, w, w]);
    expect(year("hosta")).toEqual([w, w, w, l, l, b, b, l, l, a, w, w]);
    expect(year("birch")).toEqual([w, w, w, w, l, l, l, l, l, a, w, w]);
    expect(year("miscanthus")).toEqual([w, w, w, l, l, l, l, l, b, b, b, w]);
  });

  test("agrees with the drawing from above about what stands above the ground", () => {
    for (const s of knownSpecies()) for (let month = 1; month <= 12; month++) {
      const season = seasonAt(s.name.en, month, s.form);
      const flat = lookOf(s.name.en, month, s.form);
      expect([s.id, month, buildLook(of(s, season)).triangles === 0]).toEqual([s.id, month, flat.gone]);
      if (!flat.gone) expect([s.id, month, season.state === "bloom"]).toEqual([s.id, month, flat.blooming]);
    }
  });
});
