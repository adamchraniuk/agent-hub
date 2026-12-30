import { BOARD_TITLE, type Credits, plantsInView, type Shown, sourceOf } from "@/lib/garden/picture";
import type { Species } from "@/lib/garden/catalogue";
import { formOf, GROWN, NEUTRAL } from "@/lib/garden/growth";
import type { LayoutElement } from "@/lib/types";
import type { PlantPhoto } from "@/lib/server/pictures";
import type { LookStudio } from "./lookStudio";
import { photoSrc } from "./PlantPicture";
import { borrowStudio } from "./sharedStudio";

export interface PlantBoard {
  url: string;
  /** The photos that are really on it. */
  photos: Credits;
}

const TILE = 300;
const GAP = 24;
const PAD = 12;
const HEAD = 92;
const FOOT = 44;
const INK = "#1c2730";
const QUIET = "#55636e";
const font = (size: number, style = "") => `${style} ${size}px Arial, "Helvetica Neue", sans-serif`;

interface Line { text: string; size: number; style?: string; color: string }

const unknown = (p: Shown): Species => ({ id: "", name: { pl: p.name, en: p.name }, latin: "", form: formOf(p, p.tree), spread: p.spread, height: p.height, light: [], leaf: NEUTRAL, words: [] });

function wrapped(on: CanvasRenderingContext2D, lines: Line[]): Line[] {
  return lines.flatMap((line) => {
    on.font = font(line.size, line.style);
    const rows: string[] = [];
    for (let word of line.text.split(" ")) {
      const longer = rows.length ? `${rows.at(-1)} ${word}` : word;
      if (rows.length && on.measureText(longer).width <= TILE) { rows[rows.length - 1] = longer; continue; }
      while (on.measureText(word).width > TILE) {
        let end = word.length - 1;
        while (end > 1 && on.measureText(word.slice(0, end)).width > TILE) end--;
        rows.push(word.slice(0, end));
        word = word.slice(end);
      }
      rows.push(word);
    }
    return rows.map((text) => ({ ...line, text }));
  });
}

async function photoOf(name: string, photo: PlantPhoto | undefined): Promise<ImageBitmap | null> {
  if (!photo) return null;
  try {
    const response = await fetch(photoSrc(name, photo));
    return response.ok ? await createImageBitmap(await response.blob()) : null;
  } catch {
    return null;
  }
}

/** One sheet with a numbered picture of every plant in the view: its photo, or its Look in bloom. Null for a garden without plants. */
export async function plantBoard(elements: LayoutElement[], found: Record<string, PlantPhoto>): Promise<PlantBoard | null> {
  const plants = plantsInView(elements).plants.filter((p, i, all) => all.findIndex((o) => o.tile === p.tile) === i);
  if (!plants.length) return null;
  const images = await Promise.all(plants.map((p) => photoOf(p.name, found[p.name])));
  const borrowed = images.every((image) => image) ? null : borrowStudio();
  try {
    const studio = await borrowed?.studio.catch((e: unknown) => { console.error(e); return null; });
    return drawn(plants, images, found, studio ?? null);
  } finally {
    borrowed?.giveBack();
    images.forEach((image) => image?.close());
  }
}

function drawn(plants: Shown[], images: (ImageBitmap | null)[], found: Record<string, PlantPhoto>, studio: LookStudio | null): PlantBoard {
  const canvas = document.createElement("canvas");
  const on = canvas.getContext("2d")!;
  const photos: Credits = {};
  const captions = plants.map((p, i) => {
    const photo = images[i] ? found[p.name] : undefined;
    if (photo) photos[p.name] = photo;
    const lines: Line[] = [{ text: `${p.tile}. ${p.title}`, size: 21, style: "bold", color: INK }];
    if (p.species) lines.push({ text: p.species.latin, size: 17, style: "italic", color: INK });
    lines.push({ text: photo ? `Photo: ${sourceOf(photo)}` : "Drawing: the garden program", size: 14, color: QUIET });
    if (photo && !photo.ofVariety) lines.push({ text: "Shows the species, not the variety", size: 14, color: QUIET });
    return wrapped(on, lines);
  });
  const columns = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(plants.length))));
  const heights = captions.map((lines) => lines.reduce((sum, l) => sum + l.size * 1.3, 0));
  const rows = Array.from({ length: Math.ceil(plants.length / columns) }, (_, r) => TILE + PAD + Math.max(...heights.slice(r * columns, (r + 1) * columns)) + GAP);
  canvas.width = GAP + columns * (TILE + GAP);
  canvas.height = Math.ceil(HEAD + rows.reduce((a, b) => a + b, 0) + FOOT);

  on.fillStyle = "#fff";
  on.fillRect(0, 0, canvas.width, canvas.height);
  on.textBaseline = "top";
  const write = (text: string, x: number, y: number, size: number, color: string, style?: string) => { on.font = font(size, style); on.fillStyle = color; on.fillText(text, x, y); };
  write(BOARD_TITLE, GAP, 20, 32, INK, "bold");
  write("What each plant looks like. Not a part of the garden.", GAP, 60, 17, QUIET);
  let top = HEAD;
  plants.forEach((p, i) => {
    const column = i % columns;
    if (i && !column) top += rows[i / columns - 1]!;
    const x = GAP + column * (TILE + GAP);
    const image = images[i] ?? studio?.picture({ species: p.species ?? unknown(p), state: "bloom", years: GROWN }, TILE, TILE);
    if (image) {
      const side = Math.min(image.width, image.height);
      on.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, x, top, TILE, TILE);
    } else {
      on.fillStyle = "#e6ebe4";
      on.fillRect(x, top, TILE, TILE);
    }
    let y = top + TILE + PAD;
    for (const line of captions[i]!) { write(line.text, x, y, line.size, line.color, line.style); y += line.size * 1.3; }
  });
  if (Object.keys(photos).length) write("Photos come from Wikimedia Commons and are cropped here.", GAP, canvas.height - FOOT + 8, 14, QUIET);
  return { url: canvas.toDataURL("image/jpeg", 0.85), photos };
}
