import type { Form, Shaped } from "../catalogue";

export interface PlantingKind { form: Form; leaf: string; bloom?: string; look: Shaped }

/** Small plants for pots and roofs. Each costs 120 to 390 triangles. */
export const PLANTINGS = {
  lavender: { form: "shrub", leaf: "#8ba08a", bloom: "#8a74c9", look: { shape: "spikes", settings: { spikes: 12, spikeLength: 0.07, leafWidth: 0.02 } } },
  grass: { form: "grass", leaf: "#93ab63", look: { shape: "tuft", settings: { blades: 24, bladeWidth: 0.012, plumes: 0, arch: 0.6, open: 0.6 } } },
  "blue-grass": { form: "grass", leaf: "#8fb0b0", look: { shape: "tuft", settings: { blades: 26, bladeWidth: 0.005, plumes: 0, arch: 0.5, open: 1 } } },
  /** Marguerites and other small daisies. */
  daisies: { form: "perennial", leaf: "#6f9a4b", bloom: "#fbf7ec", look: { shape: "daisy", settings: { flowers: 9, flowerSize: 0.05, centre: "#e0b030", leaves: 20, bushy: false } } },
  /** Like a pelargonium: large round heads of flowers. */
  geranium: { form: "shrub", leaf: "#5f8f4a", bloom: "#d0342c", look: { shape: "round-heads", settings: { heads: 6, headSize: 0.09, leafSize: 0.1, dryHeads: false } } },
  hosta: { form: "perennial", leaf: "#7fa694", look: { shape: "rosette", settings: { leaves: 12, leafSize: 0.7, roundness: 0.9, stalks: 0 } } },
  /** Clipped ball or cone. */
  box: { form: "shrub", leaf: "#3f7038", look: { shape: "clipped-evergreen", settings: { flatness: 0, sprigs: 60, leafSize: 0.09 } } },
  conifer: { form: "shrub", leaf: "#3f7044", look: { shape: "conifer", settings: { taper: 0.9, sprays: 80, spraySize: 0.16, scales: true } } },
  /** Hangs over the edge of a pot. */
  trailing: { form: "shrub", leaf: "#7fa05c", look: { shape: "trailing-evergreen", settings: { sprigs: 60, shoots: 8, leafSize: 0.08 } } },
  herbs: { form: "perennial", leaf: "#7da350", look: { shape: "leafy-bush", settings: { leaves: 40, leafSize: 0.12, flowers: 0, hips: false, leaf: "divided" } } },
} satisfies Record<string, PlantingKind>;
export type Planting = keyof typeof PLANTINGS;
