import { join } from "node:path";
import { createPlaces } from "agent-models/places";
import { NotOpened, openDocument, typeOf } from "documents";
import { say } from "language";
import { type FilePlace, readFilePlace } from "../agent/document";
import type { ModelCall } from "../agent/model";
import { Busy } from "./gate";
import { owner } from "./owner";

export const FILES = { kinds: [{ extensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp"], maxBytes: 8_000_000 }], atOnce: 3 };
const MAX_BYTES = FILES.kinds[0]!.maxBytes;
const MAX_PAGES = 10;
const KEPT_MS = 60 * 60_000;
const [OF_ONE, OF_ALL] = [6, 24];

export class FileRefused extends Error {}
/** Another time, on a computer with less to do, the same file may open. */
class TooSlow extends FileRefused {}
const refuse = (pl: string, en: string): never => { throw new FileRefused(say(pl, en)); };

interface Kept { person: string; type: string; content: Uint8Array | null; place: FilePlace | null; refused: FileRefused | null; until: number }
const holder = globalThis as { parcelFiles?: Map<string, Kept> };
/** Only in memory: such a document names the owners of land, so it is never written down. */
function kept(): Map<string, Kept> {
  const files = (holder.parcelFiles ??= new Map<string, Kept>());
  for (const [id, { until }] of files) if (until <= Date.now()) files.delete(id);
  return files;
}

async function bytesOf(request: Request): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      await reader!.cancel();
      refuse("Plik jest za duży. Limit to 8 MB.", "The file is too large. The limit is 8 MB.");
    }
    parts.push(part.value);
  }
  return new Uint8Array(Buffer.concat(parts));
}

/** The oldest file of the person makes room, and when there is no place at all, one of whoever keeps the most. */
function makeRoom(files: Map<string, Kept>, person: string) {
  const unread = new Map<string, string[]>();
  for (const [id, file] of files) if (file.content) unread.set(file.person, [...(unread.get(file.person) ?? []), id]);
  const own = unread.get(person) ?? [];
  if (own.length >= OF_ONE) files.delete(own[0]!);
  else if ([...unread.values()].reduce((sum, { length }) => sum + length, 0) >= OF_ALL) {
    const most = [...unread.values()].toSorted((a, b) => b.length - a.length)[0]!;
    if (most.length < 2) throw new Busy(say("Zbyt wiele plików czeka teraz na odczytanie. Spróbuj ponownie za kilka minut.", "Too many files are waiting to be read now. Try again in a few minutes."));
    files.delete(most[0]!);
  }
}

export async function keepFile(request: Request): Promise<string> {
  const person = owner();
  const content = await bytesOf(request);
  const type = typeOf(content);
  if (type === "heic") refuse("Zdjęć HEIC nie da się odczytać. Zapisz je jako JPEG.", "HEIC pictures cannot be read. Save it as JPEG.");
  if (!type) refuse("To nie jest PDF ani zdjęcie JPEG, PNG lub WebP.", "This is not a PDF or a picture in JPEG, PNG or WebP.");
  const files = kept();
  makeRoom(files, person);
  const id = crypto.randomUUID();
  files.set(id, { person, type: type!, content, place: null, refused: null, until: Date.now() + KEPT_MS });
  setTimeout(kept, KEPT_MS + 1000).unref();
  return id;
}

/** The path is not from an import, because the bundler would move the program into its own files. */
const PROGRAM = join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "documents", "src", "program.ts");

/** Each opening is a program of its own, and a large scan takes a lot of memory. */
const places = createPlaces("parcel-pages", { calls: 2, people: 1, perPerson: 1 });

async function pagesOf(content: Uint8Array, type: string, signal?: AbortSignal) {
  try {
    return await places.run(() => openDocument(PROGRAM, content, type, { maxPages: MAX_PAGES, sheets: true }, signal), { signal });
  } catch (error) {
    if (!(error instanceof NotOpened)) throw error;
    return {
      slow: () => { throw new TooSlow(say("Otwieranie tego pliku trwa zbyt długo. Zapisz go w prostszej postaci, na przykład jako zdjęcie.", "Opening this file takes too long. Save it in a simpler form, for example as a picture.")); },
      broken: () => refuse("Tego pliku nie da się otworzyć. Może być uszkodzony.", "This file cannot be opened. It may be damaged."),
      locked: () => refuse("Ten PDF jest zabezpieczony hasłem. Zapisz go bez hasła.", "This PDF is protected by a password. Save it without one."),
      long: () => refuse(`Ten PDF ma więcej niż ${MAX_PAGES} stron. Zostaw w nim strony z numerem działki.`, `This PDF has more than ${MAX_PAGES} pages. Leave the pages with the number of the plot.`),
      large: () => refuse("Obraz w tym pliku jest zbyt duży. Zapisz go w 300 dpi albo jako zdjęcie.", "The picture in this file is too large. Save it at 300 dpi or as a photo."),
    }[error.refusal]();
  }
}

/** Where the plots of a file lie. After the reading only that is kept, so the same message can be sent again. */
export async function placeOfFile(id: string, call: ModelCall, signal?: AbortSignal): Promise<FilePlace> {
  const file = kept().get(id);
  if (!file || file.person !== owner()) return refuse("Nie mam już tego pliku. Dodaj go do wiadomości jeszcze raz.", "I no longer have this file. Add it to the message again.");
  if (file.place) return file.place;
  if (file.refused) throw file.refused;
  const pages = await pagesOf(file.content!, file.type, signal).catch((error: unknown) => {
    if (error instanceof FileRefused && !(error instanceof TooSlow)) Object.assign(file, { refused: error, content: null });
    throw error;
  });
  const place = await readFilePlace(call, pages, signal);
  Object.assign(file, { place, content: null });
  return place;
}
