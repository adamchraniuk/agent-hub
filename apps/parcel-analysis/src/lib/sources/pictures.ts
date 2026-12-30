import { say } from "language";
import type { LatinName } from "../agent/latin";
import { withQuery } from "./http";

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const POLISH = "https://pl.wikipedia.org/w/api.php";
const ENGLISH = "https://en.wikipedia.org/w/api.php";
/** One of the widths that Wikimedia keeps ready. */
const WIDTH = 500;
const LARGEST = 5_000_000;
const LONGEST_WAIT = 60;
/** Without a pause Wikimedia refuses after about ten requests. */
const PAUSE = 1000;

export interface Picture {
  url: string;
  /** False when it shows the species and not the variety that was asked for. */
  ofVariety: boolean;
  author: string;
  license: string;
  page: string;
}
interface Info { mime: string; thumburl?: string; descriptionurl: string; extmetadata?: Record<string, { value: string } | undefined> }
interface Page { title: string; index?: number; pageimage?: string; imageinfo?: Info[] }
interface Answer { error?: { info: string }; query?: { pages?: Page[]; normalized?: Moved[]; redirects?: Moved[] } }
interface Moved { from: string; to: string }

const free = new Map<string, number>();
async function turn(host: string): Promise<void> {
  const at = Math.max(Date.now(), free.get(host) ?? 0);
  free.set(host, at + PAUSE);
  await new Promise((done) => setTimeout(done, at - Date.now()));
}

const headers = { "User-Agent": "parcel-demo/1.0" };
async function get(url: string, redirect: "follow" | "error" = "follow"): Promise<Response> {
  const host = new URL(url).hostname;
  for (let attempt = 0; ; attempt++) {
    await turn(host);
    const response = await fetch(url, { headers, redirect, signal: AbortSignal.timeout(15_000) });
    if (response.ok) return response;
    const wait = Number(response.headers.get("retry-after") ?? 5);
    if (response.status !== 429 || attempt === 2 || !(wait <= LONGEST_WAIT)) throw new Error(`${host}: HTTP ${response.status}`);
    free.set(host, Date.now() + wait * 1000);
  }
}
async function ask(base: string, query: Record<string, string | number>) {
  const answer = (await (await get(withQuery(base, { action: "query", format: "json", formatversion: 2, ...query }))).json()) as Answer;
  // Wikimedia refuses with status 200, for example when its search is busy.
  if (answer.error) throw new Error(`${new URL(base).hostname}: ${answer.error.info}`);
  return answer.query ?? {};
}

const IMAGE = { prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: WIDTH, iiextmetadatafilter: "Artist|LicenseShortName" };
const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&[a-z#\d]+;/g, " ").replace(/\s+/g, " ").trim();
function pictureOf(page: Page, ofVariety: boolean): Picture | null {
  const info = page.imageinfo?.[0];
  const license = plain(info?.extmetadata?.LicenseShortName?.value ?? "");
  // The author and the license have to be shown with the picture.
  if (!info?.thumburl || info.mime !== "image/jpeg" || !license) return null;
  return { url: info.thumburl, ofVariety, author: plain(info.extmetadata?.Artist?.value ?? "").slice(0, 120) || "autor nieznany", license, page: info.descriptionurl };
}

const words = (text: string) => ` ${text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’‘]/g, "").replace(/[^\p{L}\d]+/gu, " ").trim()} `;
/** Varieties of different plants share names, such as the rose and the grass 'Karl Foerster'. */
export function showsVariety(title: string, { latin, variety }: LatinName): boolean {
  const quoted = /(?:^|[\s_(])['‘](.+?)['’](?=$|[\s_.,)])/u.exec(title)?.[1];
  return words(title).includes(words(variety!)) && words(title).includes(words(latin.split(" ")[0]!)) && (!quoted || words(quoted) === words(variety!));
}

async function varietyPicture(name: LatinName): Promise<Picture | null> {
  const { pages = [] } = await ask(COMMONS, {
    generator: "search", gsrnamespace: 6, gsrlimit: 8, gsrsearch: `intitle:"${name.variety!.replaceAll('"', "")}" intitle:"${name.latin.split(" ")[0]}" filetype:bitmap`, ...IMAGE,
  });
  const species = words(name.latin.split(" ").at(-1)!);
  const other = (p: Page) => (words(p.title).includes(species) ? 0 : 1);
  return pages.toSorted((a, b) => other(a) - other(b) || (a.index ?? 0) - (b.index ?? 0)).filter((p) => showsVariety(p.title, name)).map((p) => pictureOf(p, true)).find((p) => p !== null) ?? null;
}

/** The main pictures of articles by their titles, all in two requests. */
async function articlePictures(base: string, titles: string[]): Promise<Map<string, Picture>> {
  if (!titles.length) return new Map();
  const { pages = [], normalized = [], redirects = [] } = await ask(base, { titles: titles.join("|"), redirects: 1, prop: "pageimages", piprop: "name", pilicense: "free", pilimit: 50 });
  const target = (title: string) => [...normalized, ...redirects].reduce((at, m) => (m.from === at ? m.to : at), title);
  const file = (title: string) => pages.find((p) => p.title === target(title))?.pageimage?.replaceAll("_", " ");
  const files = [...new Set(titles.map(file).filter((f) => f !== undefined))];
  if (!files.length) return new Map();
  const images = (await ask(COMMONS, { titles: files.map((f) => `File:${f}`).join("|"), ...IMAGE })).pages ?? [];
  return new Map(titles.flatMap((title) => {
    const page = images.find((p) => p.title === `File:${file(title)}`);
    const picture = page && pictureOf(page, false);
    return picture ? [[title, picture]] : [];
  }));
}

/** The Polish name without the variety: "Hosta 'Halcyon'" has no article of its own. */
export const speciesOf = (name: string) => name.replace(/\s+['‘„"].*$/u, "").trim();

/** Null for a plant without a free picture. A plant that could not be checked is not reported, so that it is asked about again. */
export async function findPictures(names: string[], latin: Map<string, LatinName>, onFound: (name: string, picture: Picture | null) => Promise<void>): Promise<void> {
  const found = new Set<string>();
  const keep = (name: string, picture: Picture | null) => {
    found.add(name);
    return onFound(name, picture);
  };
  const failed = new Set<string>();
  for (const name of names) {
    const plant = latin.get(name);
    if (!plant?.variety) continue;
    try {
      const picture = await varietyPicture(plant);
      if (picture) await keep(name, picture);
    } catch { failed.add(name); }
  }
  const rest = names.filter((n) => !found.has(n) && !failed.has(n)).slice(0, 50);
  try {
    // The Polish name first: it is the one in the project, and the Latin one comes from the model.
    const polish = await articlePictures(POLISH, [...new Set(rest.filter((n) => !latin.get(n)?.english).map(speciesOf))]);
    const other = [...new Set(rest.filter((n) => !polish.has(speciesOf(n))).flatMap((n) => latin.get(n)?.latin ?? []))];
    const english = await articlePictures(ENGLISH, other);
    for (const name of rest) {
      const picture = (latin.get(name)?.english ? undefined : polish.get(speciesOf(name))) ?? english.get(latin.get(name)?.latin ?? "");
      await keep(name, picture ? { ...picture, ofVariety: speciesOf(name) === name } : null);
    }
  } catch { /* Not reported, as promised above. */ }
}

const isFile = (url: string) => /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(url);

/** Free photos that an admin can choose from. Only titles are searched, because Commons often refuses a search in whole texts as too busy. */
export async function picturesNamed(latin: string): Promise<Picture[]> {
  const { pages = [] } = await ask(COMMONS, { generator: "search", gsrnamespace: 6, gsrlimit: 30, gsrsearch: `intitle:"${latin.replaceAll('"', "")}" filetype:bitmap`, ...IMAGE });
  return pages.toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((p) => pictureOf(p, true) ?? []).filter((p) => isFile(p.url));
}

/** The title of a file from the address of its page on Commons. Null for any other address. */
export function fileTitle(page: string): string | null {
  const found = /^https:\/\/commons\.wikimedia\.org\/wiki\/(File:[^?#]{1,500})$/.exec(page)?.[1];
  try {
    const title = found && decodeURIComponent(found).replaceAll("_", " ");
    // The sign "|" would ask for more files at once.
    return title && !/[|#<>[\]{}\p{C}]/u.test(title) ? title : null;
  } catch { return null; }
}

/** One file with its author and licence, asked for by title. */
export async function pictureTitled(title: string): Promise<Picture | null> {
  const { pages = [] } = await ask(COMMONS, { titles: title, ...IMAGE });
  return pages[0] ? pictureOf(pages[0], true) : null;
}

export async function download(url: string): Promise<Uint8Array> {
  if (!isFile(url)) throw new Error(say("Zdjęcie spoza Wikimedia Commons.", "A picture from outside Wikimedia Commons."));
  const reader = (await get(url, "error")).body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader?.read(); next && !next.done; next = await reader!.read()) {
    size += next.value.length;
    if (size > LARGEST) {
      await reader!.cancel();
      throw new Error(say("Zdjęcie jest za duże.", "The picture is too large."));
    }
    parts.push(next.value);
  }
  return new Uint8Array(Buffer.concat(parts));
}
