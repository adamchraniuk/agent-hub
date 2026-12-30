import type { Shaped } from "../garden/catalogue";
import { correctStarterSpecies } from "./starterSpecies";

const looks = (all: Record<string, Shaped>) => Object.entries(all).map(([id, look]) => correctStarterSpecies(id, { look })).join("\n");

/** A published migration, so it never changes. A correction is a new one. */
export const TREE_LOOKS = looks({
  amelanchier: { shape: "broad-crown", settings: { bark: "#9a958c", stems: 4, crownFrom: 0.16, widest: 0.6, foliage: 540, leafSize: 0.46, blossom: 0.65, starry: true, bronze: true } },
  maple: { shape: "broad-crown", settings: { bark: "#85755f", crownFrom: 0.16, widest: 0.42, foliage: 700, leafSize: 0.85, leaf: "blunt" } },
  "japanese-maple": { shape: "broad-crown", settings: { bark: "#7d7466", stems: 3, crownFrom: 0.2, widest: 0.5, layers: 0.75, bronze: true, foliage: 640, leafSize: 0.34, leaf: "pointed" } },
  apple: { shape: "broad-crown", settings: { bark: "#857c70", crownFrom: 0.26, widest: 0.4, foliage: 580, leafSize: 0.44, blossom: 0.5, fruits: 44, fruit: "#c23a2a" } },
  cherry: { shape: "broad-crown", settings: { bark: "#6e4335", bands: true, crownFrom: 0.28, widest: 0.7, foliage: 640, leafSize: 0.48, blossom: 0.85, bronze: true } },
  hornbeam: { shape: "broad-crown", settings: { bark: "#8d8b85", crownFrom: 0.1, widest: 0.35, foliage: 700, leafSize: 0.8, leaf: "pleated", dryLeaves: true } },
  pine: { shape: "mountain-pine", settings: { shoots: 150, shootSize: 0.34, cones: 7 } },
  euonymus: { shape: "trailing-evergreen", settings: { sprigs: 190, shoots: 14, leafSize: 0.12 } },
  boxwood: { shape: "clipped-evergreen", settings: { flatness: 0.05, sprigs: 200, leafSize: 0.13 } },
  yew: { shape: "conifer", settings: { taper: 0.25, sprays: 230, spraySize: 0.26, scales: false, loose: 0.6, berries: 9 } },
  thuja: { shape: "conifer", settings: { taper: 0.9, sprays: 190, spraySize: 0.3, scales: true, loose: 0.1, winterBronze: true } },
});
