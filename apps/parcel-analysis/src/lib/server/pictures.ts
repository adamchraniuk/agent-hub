import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { latinNames, type LatinName } from "../agent/latin";
import { isJpeg } from "../sources/orthophoto";
import { download, findPictures, type Picture } from "../sources/pictures";
import { writeWhole } from "./files";
import { owner } from "./owner";
import { commandModel, isFakeModel } from "./service";
import { withSpecies } from "./store";

const FOLDER = join(process.cwd(), ".local", "cache", "plants");
const RETRY_MS = 600_000;
/** Names that wait or are looked for. One garden asks for up to 50. */
export const NAMES_OF_ONE = 100;
export const NAMES_OF_ALL = 400;
const REMEMBERED = 5000;
/** The screen asks again every few seconds while it waits. Names that nobody asks about any more are not looked for. */
const LEFT_MS = 30_000;

export type PlantPhoto = Omit<Picture, "url">;
export interface PlantPictures {
  found: Record<string, PlantPhoto>;
  pending: string[];
}

const holder = globalThis as { plantSearch?: { running: Map<string, { person: string; asked: number }>; without: Map<string, number>; last: Promise<void> } };
const search = () => (holder.plantSearch ??= { running: new Map(), without: new Map(), last: Promise.resolve() });
const file = (name: string, kind: "json" | "jpg") => join(FOLDER, `${createHash("sha256").update(name.toLowerCase()).digest("hex").slice(0, 24)}.${kind}`);

export const photoFile = async (name: string): Promise<Uint8Array | null> => (existsSync(file(name, "jpg")) ? new Uint8Array(await readFile(file(name, "jpg"))) : null);

async function find(names: string[]): Promise<void> {
  // Without the Latin names a variety is not found, so those pictures would be kept as worse than they can be.
  const latin = await withSpecies(() => latinNames(commandModel(), names)).catch(() => null);
  await findPictures(latin ? names : names.filter((n) => !/['‘„"]/u.test(n)), latin ?? new Map<string, LatinName>(), async (name, picture) => {
    if (!picture) return;
    const image = await download(picture.url).catch(() => null);
    if (!image || !isJpeg(image)) return;
    const { url: _, ...photo } = picture;
    await writeWhole(file(name, "jpg"), image);
    await writeWhole(file(name, "json"), JSON.stringify(photo));
    search().running.delete(name);
  });
}

/** Answers at once with what is known. The rest is looked for in the background, because Wikimedia allows about one request a second. */
export async function plantPictures(names: string[]): Promise<PlantPictures> {
  const { running, without } = search();
  const found: PlantPictures["found"] = {};
  for (const name of names) if (existsSync(file(name, "json"))) found[name] = JSON.parse(await readFile(file(name, "json"), "utf8")) as PlantPhoto;
  for (const [name, at] of without) if (Date.now() - at >= RETRY_MS || without.size > REMEMBERED) without.delete(name);
  for (const n of names) if (running.has(n)) running.get(n)!.asked = Date.now();
  const unknown = names.filter((n) => !found[n] && !running.has(n) && !without.has(n));
  const person = owner();
  const room = Math.min(NAMES_OF_ALL - running.size, NAMES_OF_ONE - [...running.values()].filter((r) => r.person === person).length);
  const wanted = isFakeModel() ? [] : unknown.slice(0, Math.max(0, room));
  // Names without room are "pending" too, so that the screen asks again.
  const later = isFakeModel() ? [] : unknown.slice(wanted.length);
  if (wanted.length) {
    wanted.forEach((n) => running.set(n, { person, asked: Date.now() }));
    search().last = search().last.then(() => {
      const left = Date.now() - LEFT_MS;
      const still = wanted.filter((n) => running.get(n)!.asked > left || !running.delete(n));
      if (still.length) return find(still);
    }).catch(console.error).finally(() => wanted.forEach((n) => {
      if (running.delete(n)) without.set(n, Date.now());
    }));
  }
  return { found, pending: names.filter((n) => !found[n] && (running.has(n) || later.includes(n))) };
}
