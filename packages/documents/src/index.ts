import { spawn } from "node:child_process";

/** The text of a page, or a JPEG of it in base64 when it has none. A large sheet may have both. */
export type Page = { text: string; image?: string } | { image: string };
export type Refusal = "broken" | "locked" | "long" | "large" | "slow";
export type Answer = { pages: Page[] } | { refused: Exclude<Refusal, "slow">; why?: string };

export interface Opening {
  maxPages: number;
  /** Only this page, always as a picture. */
  only?: number;
  /** Also a picture of each page larger than A4, such as a map. */
  sheets?: boolean;
}

export class NotOpened extends Error {
  override name = "NotOpened";
  constructor(readonly refusal: Refusal) {
    super(`The document was not opened: ${refusal}`);
  }
}

const TIMEOUT_MS = 40_000;
const BUN = process.versions.bun ? process.execPath : "bun";

/** The kind of a file by its content: a name and a declared type may say anything. */
export function typeOf(content: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | "heic" | null {
  const start = Buffer.from(content.subarray(0, 1024)).toString("latin1");
  if (start.includes("%PDF-")) return "application/pdf";
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^RIFF[^]{4}WEBP/.test(start)) return "image/webp";
  return /^[^]{4}ftyp(hei|hev|mif1|msf1)/.test(start) ? "heic" : null;
}

/**
 * Opens what somebody sent in a program of its own, without any settings or keys: a file made to break its reader
 * then takes only itself down, and one that never ends is stopped. `program` is the path of `documents/program`,
 * which each app finds itself, because a bundler moves this module away from it.
 */
export async function openDocument(program: string, content: Uint8Array, type: string, how: Opening, signal?: AbortSignal): Promise<Page[]> {
  signal?.throwIfAborted();
  const child = spawn(BUN, ["--no-env-file", program, type, JSON.stringify(how)], {
    stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR } as unknown as NodeJS.ProcessEnv, timeout: TIMEOUT_MS, killSignal: "SIGKILL", signal,
  });
  const parts: Buffer[] = [];
  child.stdout.on("data", (part: Buffer) => parts.push(part));
  // A program that has already refused the file does not read the rest of it.
  child.stdin.on("error", () => {});
  child.stdin.end(content);
  const [code, killed] = await new Promise<[number | null, NodeJS.Signals | null]>((done, fail) => child.on("error", fail).on("close", (...ended) => done(ended))).catch((error: unknown) => {
    signal?.throwIfAborted();
    throw error;
  });
  signal?.throwIfAborted();
  if (killed) throw new NotOpened("slow");
  if (code !== 0) throw new Error(`The program that opens files ended with ${code}`);
  const said = Buffer.concat(parts).toString();
  const answer = JSON.parse(said.slice(said.lastIndexOf("\n"))) as Answer;
  if ("pages" in answer) return answer.pages;
  if (answer.why) console.warn(`A document was not opened, ${answer.refused}: ${answer.why.replace(/\s+/g, " ").slice(0, 300)}`);
  throw new NotOpened(answer.refused);
}
