import type { Shaped } from "../garden/catalogue";
import { correctStarterSpecies } from "./starterSpecies";

const LOOKS: Record<string, Shaped> = {
  "panicle-hydrangea": { shape: "cone-heads", settings: { heads: 30, headLength: 0.34, headWidth: 0.27, pairs: false, dryHeads: true, leaves: 84, leafSize: 0.36, leaf: "toothed", legs: 0.1, bark: "#7d5f45" } },
  lilac: { shape: "cone-heads", settings: { heads: 36, headLength: 0.5, headWidth: 0.27, pairs: true, dryHeads: false, leaves: 90, leafSize: 0.6, leaf: "heart", legs: 0.2, bark: "#80766a" } },
  ninebark: { shape: "flat-heads", settings: { stems: 24, stemColour: "#7a5338", spreading: 0.7, heads: 30, headSize: 0.15, domed: 0.7, leaves: 80, leafSize: 0.46, leaf: "lobed" } },
  dogwood: { shape: "flat-heads", settings: { stems: 44, stemColour: "#c22420", spreading: 0.15, heads: 24, headSize: 0.14, domed: 0.15, leaves: 76, leafSize: 0.44, leaf: "paired" } },
  "japanese-spirea": { shape: "flat-heads", settings: { stems: 30, stemColour: "#8a5a3c", spreading: 0.3, heads: 30, headSize: 0.09, domed: 0.3, leaves: 80, leafSize: 0.2, leaf: "fine" } },
  "grey-spirea": { shape: "garlands", settings: { branches: 44, arch: 0.9, bark: "#86654a", sprayWidth: 0.5, flowersEverywhere: true, berries: false } },
  barberry: { shape: "garlands", settings: { branches: 46, arch: 0.8, bark: "#7a4a38", sprayWidth: 0.34, flowersEverywhere: false, berries: true } },
  cinquefoil: { shape: "leafy-bush", settings: { leaves: 80, leafSize: 0.24, flowers: 40, flowerSize: 0.034, hips: false, leaf: "fingers", flower: "saucer" } },
  heather: { shape: "shoots", settings: { shoots: 110, shootWidth: 0.11, flowering: 0.5 } },
  rhododendron: { shape: "leathery-bush", settings: { leaves: 90, leafSize: 0.4, whorled: true, heads: 26, headSize: 0.22, candles: false } },
  "cherry-laurel": { shape: "leathery-bush", settings: { leaves: 90, leafSize: 0.36, whorled: false, heads: 26, headSize: 0.055, candles: true } },
};

/** A published migration, so it never changes. A correction is a new one. */
export const SHRUB_LOOKS = Object.entries(LOOKS).map(([id, look]) => correctStarterSpecies(id, { look })).join("\n");
