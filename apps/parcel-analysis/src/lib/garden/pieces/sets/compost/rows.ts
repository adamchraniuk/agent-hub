import type { Rows } from "../../define";
import type { BUILDS } from "./builds";

export const ROWS: Rows<typeof BUILDS> = [
  { id: "compost-three-bays", pl: "Kompostownik z desek, trzy komory", en: "Wooden compost bin with three bays", style: "classic", materials: ["wood"], width: 2.7, depth: 1, height: 0.95, build: "slatted-bays",
    description: "Three compost bays side by side of rough sawn brown boards with air gaps, front boards slid out to different heights, filled with fresh, half-rotten and ready compost" },
  { id: "compost-thermo-bin", pl: "Termokompostownik z klapą", en: "Closed thermal compost bin", style: "modern", materials: ["plastic"], width: 0.8, depth: 0.8, height: 1.05, build: "thermo-bin",
    description: "Closed dark green plastic compost bin with ribbed walls that narrow to the top, a domed lid with a handle, air slots and a hatch at the bottom" },
  { id: "compost-tumbler", pl: "Kompostownik obrotowy", en: "Compost tumbler", style: "industrial", materials: ["plastic", "metal"], width: 1.1, depth: 0.72, height: 1.15, build: "tumbler",
    description: "Black eight-sided plastic compost drum on a steel axle in a grey pipe frame, with a light green sliding hatch and air holes in its ends" },
];
