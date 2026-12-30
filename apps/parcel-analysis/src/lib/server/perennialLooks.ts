import type { Shaped } from "../garden/catalogue";
import { correctStarterSpecies } from "./starterSpecies";

const LOOKS: Record<string, Shaped> = {
  "reed-grass": { shape: "tuft", settings: { blades: 36, bladeWidth: 0.012, arch: 0.3, plumes: 15, plumeLength: 0.42, plumeWidth: 0.15, open: 0.15, leafy: 0.75 } },
  "fountain-grass": { shape: "tuft", settings: { blades: 40, bladeWidth: 0.01, arch: 0.95, plumes: 15, plumeLength: 0.16, plumeWidth: 0.4, bristles: true, open: 0.7, leafy: 0.85 } },
  "blue-fescue": { shape: "tuft", settings: { blades: 64, bladeWidth: 0.004, arch: 0.6, plumes: 0, open: 1 } },
  coneflower: { shape: "daisy", settings: { flowers: 14, flowerSize: 0.115, petalsDown: 0.4, centre: "#a8501c", centreHeight: 0.8, leaves: 46, leafSize: 0.2, leafy: 0.65 } },
  rudbeckia: { shape: "daisy", settings: { flowers: 24, flowerSize: 0.075, petalsDown: 0.35, centre: "#2e1a12", centreHeight: 0.45, leaves: 50, leafSize: 0.17, leafy: 0.7 } },
  aster: { shape: "daisy", settings: { flowers: 60, flowerSize: 0.04, petalsDown: 0, centre: "#e8b92e", centreHeight: 0.2, leaves: 60, leafSize: 0.11, leafy: 0.9, bushy: true, seedHeads: false } },
  catmint: { shape: "spikes", settings: { spikes: 40, spikeLength: 0.13, cushion: 0.7, leafWidth: 0.028, broadLeaves: true, lean: 0.75, loose: true } },
  sage: { shape: "spikes", settings: { spikes: 30, spikeLength: 0.21, cushion: 0.45, leafWidth: 0.045, broadLeaves: true, lean: 0.45, loose: true } },
  sedum: { shape: "fleshy-stems", settings: { heads: 13, headSize: 0.135, dome: 0.35, leafSize: 0.11, leafWidth: 0.75 } },
  daylily: { shape: "strap-leaves", settings: { leaves: 46, leafWidth: 0.036, arch: 0.9, flowers: 10, flowerSize: 0.15, throat: "#f4c738" } },
  peony: { shape: "leafy-bush", settings: { leaves: 66, leafSize: 0.27, flowers: 9, flowerSize: 0.15, hips: false, leaf: "divided", flower: "bowl" } },
  cranesbill: { shape: "lobed-mound", settings: { leaves: 42, leafSize: 0.1, leafy: 0.75, stalks: 13, flowerSize: 0.03, airy: false } },
  heuchera: { shape: "lobed-mound", settings: { leaves: 40, leafSize: 0.13, leafy: 0.55, stalks: 12, flowerSize: 0.01, airy: true } },
  fern: { shape: "fern", settings: { fronds: 17, frondWidth: 0.5, arch: 0.8, leafy: 1, plumes: 0 } },
  astilbe: { shape: "fern", settings: { fronds: 22, frondWidth: 0.65, arch: 0.9, leafy: 0.6, plumes: 13, plumeLength: 0.27 } },
  bergenia: { shape: "rosette", settings: { leaves: 24, leafSize: 0.65, roundness: 0.95, stalks: 6, smooth: true, bunches: true } },
  periwinkle: { shape: "ground-cover", settings: { pairs: 85, leafSize: 0.065, leafWidth: 0.55, flowers: 14, flowerSize: 0.035 } },
};

/** A published migration, so it never changes. A correction is a new one. */
export const PERENNIAL_LOOKS = Object.entries(LOOKS).map(([id, look]) => correctStarterSpecies(id, { look })).join("\n");
