import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { say } from "language";
import { latinNames, type LatinName } from "../agent/latin";
import { type Photo, speciesOf } from "../garden/catalogue";
import { isJpeg } from "../sources/orthophoto";
import { download, fileTitle, findPictures, type Picture, pictureTitled } from "../sources/pictures";
import { writeWhole } from "./files";
import { owner } from "./owner";
import { commandModel, isFakeModel } from "./service";
import { withCatalogue } from "./store";

const FOLDER = join(process.cwd(), ".local", "cache", "plants");
const RETRY_MS = 600_000;
/** Names that wait or are looked for. One garden asks for up to 50. */
export const NAMES_OF_ONE = 100;
export const NAMES_OF_ALL = 400;
const REMEMBERED = 5000;
/** The screen asks again every few seconds while it waits. Names that nobody asks about any more are not looked for. */
const LEFT_MS = 30_000;

export interface PlantPhoto extends Omit<Picture, "url"> {
  /** Changes when an admin chooses another photo, so that a browser does not show the one it kept. */
  version?: string;
}
export interface PlantPictures {
  found: Record<string, PlantPhoto>;
  pending: string[];
}

const holder = globalThis as { plantSearch?: { running: Map<string, { person: string; asked: number }>; without: Map<string, number>; last: Promise<void> } };
const search = () => (holder.plantSearch ??= { running: new Map(), without: new Map(), last: Promise.resolve() });
const file = (name: string, kind: "json" | "jpg") => join(FOLDER, `${createHash("sha256").update(name.toLowerCase()).digest("hex").slice(0, 24)}.${kind}`);

const chosenFile = (path: string) => (/^chosen-[0-9a-f]{24}\.jpg$/.test(path) ? join(FOLDER, path) : null);
/** The photo that an admin chose for the Species of this name. A variety keeps a photo of its own. */
const chosenFor = (name: string): Photo | null => (/\s['‘„"]/u.test(name) ? null : speciesOf(name)?.photo ?? null);

export async function photoFile(name: string): Promise<Uint8Array | null> {
  const chosen = await withCatalogue(async () => chosenFor(name));
  const path = chosen ? chosenFile(chosen.path) : file(name, "jpg");
  return path && existsSync(path) ? new Uint8Array(await readFile(path)) : null;
}

export class PhotoRefused extends Error {}

/** Fetches the photo from its page on Wikimedia Commons. The author and the licence come from there too. */
export async function keepPhoto(page: string): Promise<Photo> {
  const title = fileTitle(page);
  if (!title) throw new PhotoRefused(say("Zdjęcie może pochodzić tylko z Wikimedia Commons.", "A photo can come only from Wikimedia Commons."));
  const failed = () => new PhotoRefused(say("Nie udało się pobrać tego zdjęcia z Wikimedia. Wybierz inne albo spróbuj za chwilę.", "This photo could not be fetched from Wikimedia. Choose another one or try again in a moment."));
  const picture = await pictureTitled(title).catch(() => null);
  const image = picture && (await download(picture.url).catch(() => null));
  if (!image || !isJpeg(image)) throw failed();
  const path = `chosen-${createHash("sha256").update(title).digest("hex").slice(0, 24)}.jpg`;
  await writeWhole(join(FOLDER, path), image);
  return { path, author: picture.author, license: picture.license, page };
}

async function find(all: string[]): Promise<void> {
  const names: string[] = [];
  const chosen = await withCatalogue(async () => all.map(chosenFor));
  for (const [i, name] of all.entries()) {
    if (!chosen[i]) names.push(name);
    else if (await keepPhoto(chosen[i].page).catch(() => null)) search().running.delete(name);
  }
  if (!names.length) return;
  // Without the Latin names a variety is not found, so those pictures would be kept as worse than they can be.
  const latin = await withCatalogue(() => latinNames(commandModel("plants"), names)).catch(() => null);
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
  const chosen = new Map(await withCatalogue(async () => names.flatMap((name): [string, Photo][] => { const photo = chosenFor(name); return photo ? [[name, photo]] : []; })));
  for (const [name, { path, author, license, page }] of chosen) if (existsSync(chosenFile(path) ?? "")) found[name] = { author, license, page, ofVariety: true, version: path };
  for (const name of names) if (!chosen.has(name) && existsSync(file(name, "json"))) found[name] = JSON.parse(await readFile(file(name, "json"), "utf8")) as PlantPhoto;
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
