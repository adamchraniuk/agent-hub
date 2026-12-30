/** Small pictures of leaves and flowers. They stand in one texture, and `components/plantPictures.ts` draws them. */
export const PICTURES = ["white", "birch", "fountain", "blade", "rose-leaf", "rose", "plume", "heart", "toothed", "head", "floret", "sprig", "simple-flower",
  "toothed-sprig", "heart-sprig", "lobed-sprig", "paired-sprig", "fingers", "fine-sprig", "saucers", "panicle", "umbel", "whorl", "leathery-sprig", "leafy-spray", "blossom-spray", "bare-spray", "berries", "shoots",
  "maple-leaves", "palm-leaves", "pleated-leaves", "blossom", "starry-blossom", "small-leaves", "dense-leaves", "scale-spray", "needle-spray", "needles", "oval-leaves",
  "leaf", "lobed", "frond", "divided", "daisy", "five", "brush", "star-head", "feather", "spray", "paddle", "ring-spike", "hair"] as const;
export type Picture = (typeof PICTURES)[number];

/** With 512 pixels for a picture the texture stays within 4096, the limit of weak graphics cards. */
export const COLUMNS = 8;
export const ROWS = Math.ceil(PICTURES.length / COLUMNS);

export type UV = [number, number];
/** Keeps the neighbour's pixels out of smaller copies of the texture. */
const EDGE = 0.012;
/** A place in the texture. `x` goes from left to right and `y` from the bottom of the picture up, both 0 to 1. */
export function inPicture(picture: Picture, x: number, y: number): UV {
  const i = PICTURES.indexOf(picture);
  const inside = (k: number) => EDGE + k * (1 - 2 * EDGE);
  return [((i % COLUMNS) + inside(x)) / COLUMNS, (Math.floor(i / COLUMNS) + inside(1 - y)) / ROWS];
}
