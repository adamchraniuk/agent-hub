import type { Surface } from "./surfaces";

/** What a part is made of. */
export interface Paint { surface: Surface; colour: string }
const of = (surface: Surface, usual = "#ffffff") => (colour: string = usual): Paint => ({ surface, colour });

/** Tones of wood as they look outdoors. */
export const WOOD = { spruce: "#dcb582", pine: "#cf9f66", larch: "#c08650", oak: "#ab7d4e", teak: "#a8713f", thermo: "#7d5233", walnut: "#6b4a33", chestnut: "#8a4b2c", grey: "#a39d92", dark: "#4c3a2e", charred: "#2b2826" } as const;

export const wood = of("wood", WOOD.pine);
export const roughWood = of("rough-wood", WOOD.grey);
export const paintedWood = of("painted-wood");
export const bark = of("bark", "#7b6450");
export const logEnd = of("log-end", "#d9b27c");
export const rattan = of("rattan", "#8a6a4c");
export const fabric = of("fabric", "#d9d2c3");
export const ropes = of("rope", "#c9b48b");
/** Powder-coated steel or aluminium. */
export const metal = of("metal", "#33383d");
export const steel = of("steel", "#cfd3d6");
export const galvanised = of("galvanised", "#c3c9cc");
export const corrugated = of("corrugated", "#b7bdc0");
export const castIron = of("cast-iron", "#45423f");
export const rustedSteel = of("rusted-steel", "#a8623a");
export const stone = of("stone", "#a8a39a");
export const masonry = of("masonry", "#b5ab9b");
export const redBrick = of("red-brick");
export const yellowBrick = of("yellow-brick");
export const darkBrick = of("dark-brick");
export const concrete = of("concrete", "#bdbab3");
export const plastic = of("plastic", "#4a4f52");
export const rubber = of("rubber", "#2a2a2b");
export const shingles = of("shingles", "#6d4038");
export const shakes = of("shakes", "#a58262");
export const tiles = of("tiles", "#b0593a");
export const felt = of("felt", "#5d6062");
export const thatch = of("thatch", "#c2a56c");
export const glass = of("glass", "#cfe3e6");
export const polycarbonate = of("polycarbonate", "#dfe8ea");
export const sand = of("sand", "#e6d2a0");
export const soil = of("soil", "#6b4f38");
export const gravel = of("gravel", "#cfc8bb");
export const compost = of("compost");
export const water = of("water", "#4d6b6c");
export const ash = of("ash", "#b8b3ab");
export const embers = of("embers");
export const flame = of("flame");
export const net = of("net", "#2c3033");
export const wire = of("wire", "#aab0b3");
export const chains = of("chain", "#b9bec1");
