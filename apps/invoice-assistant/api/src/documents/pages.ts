import { fileURLToPath } from "node:url";
import { createPlaces } from "agent-models/places";
import { NotOpened, openDocument, type Page } from "documents";
import { Refused, refuse } from "../imports/source.ts";

/** Another time, on a computer with less to do, the same file may open. */
export class TooSlow extends Refused {}

const PROGRAM = fileURLToPath(import.meta.resolve("documents/program"));
const MAX_PAGES = 10;

const places = createPlaces("invoices-pages", { calls: 3, people: 1, perPerson: 1 });

function open(content: Uint8Array, type: string, only: number | undefined, signal?: AbortSignal): Promise<Page[]> {
  return places.run(async () => {
    try {
      return await openDocument(PROGRAM, content, type, { maxPages: MAX_PAGES, only }, signal);
    } catch (error) {
      if (!(error instanceof NotOpened)) throw error;
      return {
        slow: () => { throw new TooSlow({ pl: "Odczytanie tego pliku trwa zbyt długo. Zapisz go w prostszej postaci, na przykład jako zdjęcie.", en: "Opening this file takes too long. Save it in a simpler form, for example as a picture." }); },
        broken: () => refuse("Tego pliku nie da się otworzyć. Może być uszkodzony.", "This file cannot be opened. It may be damaged."),
        locked: () => refuse("Ten PDF jest zabezpieczony hasłem. Zapisz go bez hasła.", "This PDF is protected by a password. Save it without one."),
        long: () => refuse(`Ten PDF ma więcej niż ${MAX_PAGES} stron. Zostaw w nim samą fakturę.`, `This PDF has more than ${MAX_PAGES} pages. Leave only the invoice in it.`),
        large: () => refuse("Obraz w tym pliku jest zbyt duży. Zeskanuj fakturę w 300 dpi albo zapisz ją jako zdjęcie.", "The picture in this file is too large. Scan the invoice at 300 dpi or save it as a photo."),
      }[error.refusal]();
    }
  }, { signal });
}

export const pagesOf = (content: Uint8Array, type: string, signal?: AbortSignal) => open(content, type, undefined, signal);

/** One page as a JPEG, whatever the file is. */
export async function pictureOf(content: Uint8Array, type: string, page: number): Promise<Buffer | null> {
  const [found] = await open(content, type, page);
  return found?.image ? Buffer.from(found.image, "base64") : null;
}
