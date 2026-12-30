import { afterAll, beforeAll, expect, test } from "bun:test";
import { emptyStore } from "@/testing/store";
import type { LayoutElement } from "../types";
import { showSpecies, speciesById } from "./catalogue";
import { formOf, lookOf, standingTree } from "./growth";
import { buildLook, seasonAt } from "./looks/look";

beforeAll(async () => showSpecies(await (await emptyStore()).species.all()));
afterAll(() => showSpecies(null));

const hedge = (name: string, height: number) => ({ name, height });

test("a low hedge of a tree or a shrub species is woody, so it stands in winter", () => {
  for (const [name, height] of [["Grab pospolity", 0.8], ["Grab pospolity", 1.6], ["Bukszpan wieczniezielony", 0.4]] as const) {
    const plant = hedge(name, height);
    expect([name, height, formOf(plant)]).toEqual([name, height, "shrub"]);
    expect(lookOf(plant, 1, formOf(plant)).gone).toBe(false);
  }
  const hornbeam = buildLook({ species: speciesById("hornbeam"), form: formOf(hedge("Grab pospolity", 0.8)), spread: 0.5, height: 0.8, years: 20, ...seasonAt("Grab pospolity", 1, "shrub") });
  expect(hornbeam.triangles).toBeGreaterThan(100);
});

test("a known species keeps its form, a tree stands as a tree, and only an unknown plant is guessed by its height", () => {
  expect(formOf(hedge("Miskant chiński", 1.6))).toBe("grass");
  expect(formOf(hedge("Róża okrywowa", 0.8))).toBe("shrub");
  expect(formOf(hedge("Lilak pospolity", 3.5), true)).toBe("tree");
  expect([0.5, 1.5].map((height) => formOf(hedge("Zagadka", height)))).toEqual(["perennial", "shrub"]);
});

test("the drawing from above shows bergenia red through the winter and green in summer, as the 3D garden does", () => {
  const fill = (month: number) => lookOf("Bergenia sercowata", month, "perennial").fill;
  const { leaf, autumn } = speciesById("bergenia")!;
  expect([11, 12, 1, 2, 3].map(fill)).toEqual(Array(5).fill(autumn));
  expect([6, 7, 8].map(fill)).toEqual(Array(3).fill(leaf));
  expect(lookOf("Barwinek pospolity", 1, "perennial").fill).toBe(speciesById("periwinkle")!.leaf);
});

const tree = (more: Partial<LayoutElement>): LayoutElement => ({ id: "t", kind: "tree", label: "Drzewo", x: 0, y: 0, width: 4, depth: 4, rotation: 0, plants: [{ name: "Brzoza brodawkowata", count: 1, spread: 6, height: 15 }], ...more });

test("a tree that already grows on the plot has its present size at every age of the garden, a new one grows", () => {
  const size = (e: LayoutElement, years: number) => {
    const { geometry } = buildLook({ species: speciesById("birch"), form: "tree", state: "leaves", ...standingTree(e, years) });
    geometry.computeBoundingBox();
    return geometry.boundingBox!.max.y;
  };
  const old = tree({ existing: true, height: 9 });
  for (const years of [0, 5, 20]) expect(size(old, years)).toBeCloseTo(9, 0);
  expect(size(tree({}), 0)).toBeLessThan(size(tree({}), 20) * 0.4);
  expect(standingTree(tree({ existing: true, plants: undefined }), 1)).toEqual({ spread: 4, height: 4, years: 20 });
});
