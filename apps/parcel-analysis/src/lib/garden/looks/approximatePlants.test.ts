import { afterAll, beforeAll, expect, test } from "bun:test";
import type { LayoutElement } from "@/lib/types";
import { emptyStore } from "@/testing/store";
import { showSpecies, speciesById } from "../catalogue";
import { approximatePlants } from "./approximatePlants";

beforeAll(async () => {
  const species = await (await emptyStore()).species.all();
  showSpecies(species.map((s) => (s.id === "bergenia" ? { ...s, look: { shape: "no such shape", settings: {} } } : s)));
});
afterAll(() => showSpecies(null));

const element = (more: Partial<LayoutElement>): LayoutElement => ({ id: "e", kind: "bed", label: "Rabata", x: 0, y: 0, width: 2, depth: 2, rotation: 0, ...more });
const plant = (name: string) => ({ name, count: 1, spread: 1, height: 1 });

test("a plant has an approximate look when no species has its name, or its species has no valid look", () => {
  const known = speciesById("lavender")!.name.pl;
  const broken = speciesById("bergenia")!.name.pl;
  const plants = [plant(known), plant(`${known} 'Hidcote'`), plant(broken), plant("Smokowiec")];
  expect(approximatePlants([element({ plants }), element({ plants: [plant("smokowiec")] })])).toEqual([broken, "Smokowiec"]);
});

test("a tree that stands on the plot counts by its name, and by its label when nobody knows the name", () => {
  const birch = element({ kind: "tree", existing: true, label: "Brzoza przy bramie", plants: [plant(speciesById("birch")!.name.pl)] });
  expect(approximatePlants([birch, element({ kind: "tree", existing: true, label: "Duże drzewo" }), element({ kind: "terrace", label: "Taras" }), element({ label: "Pusta rabata" })])).toEqual(["Duże drzewo"]);
});
