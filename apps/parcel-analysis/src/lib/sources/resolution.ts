import { say } from "language";
import { extractText, getDocumentProxy } from "unpdf";
import { getPublic, isPublic, NotPublic } from "./publicHttp";

const MAX_PDF = 80_000_000;
const TIMEOUT_MS = 45_000;
const refused = () => new Error(say("adres uchwały nie prowadzi do publicznej strony", "the address of the resolution does not lead to a public page"));

async function download(url: string): Promise<Uint8Array> {
  let failure: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((next) => setTimeout(next, 600));
    try {
      const { status, body } = await getPublic(url, { maxBytes: MAX_PDF, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (status !== 200) throw new Error(`HTTP ${status}`);
      return body;
    } catch (error) {
      if (error instanceof NotPublic) throw refused();
      failure = error;
    }
  }
  throw new Error(`${new URL(url).hostname}: ${failure instanceof Error ? failure.message : String(failure)}`);
}

/** Readers of PDF accept the header within the first kilobyte. */
const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-");

/** Text of each page. Pages that hold only a drawing come out short or garbled and are left as they are. */
export async function readResolution(url: string): Promise<string[]> {
  if (!isPublic(new URL(url))) throw refused();
  const file = await download(url);
  if (!isPdf(file)) throw new Error(say("pod adresem uchwały nie ma pliku PDF", "there is no PDF file at the address of the resolution"));
  const { text } = await extractText(await getDocumentProxy(file), { mergePages: false });
  return text;
}
