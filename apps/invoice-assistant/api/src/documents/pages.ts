import { fileURLToPath } from "node:url";
import { createPlaces } from "agent-models/places";
import { Refused, refuse } from "../imports/source.ts";

/** The text of a page, or a JPEG of it in base64 when it has none. */
export type Page = { text: string } | { image: string };
export type Answer = { pages: Page[] } | { refused: "broken" | "locked" | "long" | "large"; why?: string };

/** Another time, on a computer with less to do, the same file may open. */
export class TooSlow extends Refused {}

const PROGRAM = fileURLToPath(new URL("program.ts", import.meta.url));
const MAX_PAGES = 10;
const TIMEOUT_MS = 40_000;

const places = createPlaces("invoices-pages", { calls: 3, people: 1, perPerson: 1 });

/**
 * Opens what somebody sent in a program of its own, without any settings or keys: a file made to break its reader
 * then takes only itself down, and one that never ends is stopped.
 */
function open(content: Uint8Array, type: string, only: number | undefined, signal?: AbortSignal): Promise<Page[]> {
  return places.run(async () => {
    const program = Bun.spawn([process.execPath, "--no-env-file", PROGRAM, type, String(MAX_PAGES), ...(only ? [String(only)] : [])], {
      stdin: content, stdout: "pipe", stderr: "ignore", env: { TMPDIR: process.env.TMPDIR }, timeout: TIMEOUT_MS, killSignal: "SIGKILL", signal,
    });
    const said = await new Response(program.stdout).text();
    await program.exited;
    signal?.throwIfAborted();
    if (program.signalCode) throw new TooSlow({ pl: "Odczytanie tego pliku trwa zbyt długo. Zapisz go w prostszej postaci, na przykład jako zdjęcie.", en: "Opening this file takes too long. Save it in a simpler form, for example as a picture." });
    if (program.exitCode !== 0) throw new Error(`The program that opens files ended with ${program.exitCode}`);
    const answer = JSON.parse(said.slice(said.lastIndexOf("\n"))) as Answer;
    if ("pages" in answer) return answer.pages;
    if (answer.why) console.warn(`A document was not opened, ${answer.refused}: ${answer.why.replace(/\s+/g, " ").slice(0, 300)}`);
    return {
      broken: () => refuse("Tego pliku nie da się otworzyć. Może być uszkodzony.", "This file cannot be opened. It may be damaged."),
      locked: () => refuse("Ten PDF jest zabezpieczony hasłem. Zapisz go bez hasła.", "This PDF is protected by a password. Save it without one."),
      long: () => refuse(`Ten PDF ma więcej niż ${MAX_PAGES} stron. Zostaw w nim samą fakturę.`, `This PDF has more than ${MAX_PAGES} pages. Leave only the invoice in it.`),
      large: () => refuse("Obraz w tym pliku jest zbyt duży. Zeskanuj fakturę w 300 dpi albo zapisz ją jako zdjęcie.", "The picture in this file is too large. Scan the invoice at 300 dpi or save it as a photo."),
    }[answer.refused]();
  }, { signal });
}

export const pagesOf = (content: Uint8Array, type: string, signal?: AbortSignal) => open(content, type, undefined, signal);

/** One page as a JPEG, whatever the file is. */
export async function pictureOf(content: Uint8Array, type: string, page: number): Promise<Buffer | null> {
  const [found] = await open(content, type, page);
  return found && "image" in found ? Buffer.from(found.image, "base64") : null;
}
