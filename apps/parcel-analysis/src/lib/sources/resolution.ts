import { say } from "language";
import { extractText, getDocumentProxy } from "unpdf";
import { fetchBytes } from "./http";

/** The address comes from a public register, so it must not lead to a device in the local network. */
const isPublic = ({ protocol, hostname }: URL) => protocol === "https:" && /^[a-z\d.-]+\.pl$/i.test(hostname);

/** Text of each page. Pages that hold only a drawing come out short or garbled and are left as they are. */
export async function readResolution(url: string): Promise<string[]> {
  if (!isPublic(new URL(url))) throw new Error(say("adres uchwały nie prowadzi do publicznej strony w domenie .pl", "the address of the resolution does not lead to a public page in the .pl domain"));
  const pdf = await getDocumentProxy(await fetchBytes(url, 2, 45_000));
  const { text } = await extractText(pdf, { mergePages: false });
  return text;
}
