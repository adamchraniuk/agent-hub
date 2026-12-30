import type { Shaped } from "../garden/catalogue";
import { correctStarterSpecies } from "./starterSpecies";

const looks = (all: Record<string, Shaped>) => Object.entries(all).map(([id, look]) => correctStarterSpecies(id, { look })).join("\n");

/** A published migration, so it never changes. A correction is a new one. */
export const FIRST_LOOKS = looks({
  miscanthus: { shape: "tuft", settings: { blades: 66, bladeWidth: 0.026, arch: 0.85, plumes: 15, plumeLength: 0.42 } },
  rose: { shape: "leafy-bush", settings: { leaves: 76, leafSize: 0.23, flowers: 28, flowerSize: 0.11, hips: true } },
  birch: { shape: "hanging-crown", settings: { bark: "#efece4", marks: true, branches: 28, foliage: 560, hang: 1.7 } },
  lavender: { shape: "spikes", settings: { spikes: 32, spikeLength: 0.085, cushion: 0.55, leafWidth: 0.015 } },
  hydrangea: { shape: "round-heads", settings: { heads: 22, headSize: 0.25, leafSize: 0.24, dryHeads: true } },
  hosta: { shape: "rosette", settings: { leaves: 30, leafSize: 0.6, roundness: 1.1, stalks: 5 } },
});
