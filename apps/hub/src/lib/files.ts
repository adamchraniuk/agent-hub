import type { Say } from "language";
import type { FileRef, FilesOffer, TakenFiles } from "./contract";

const extensionOf = (name: string) => /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? "";
const megabytes = (bytes: number) => `${bytes / 1_000_000} MB`;
const kindOf = ({ kinds }: TakenFiles, name: string) => kinds.find(({ extensions }) => extensions.includes(extensionOf(name)));

export const takerOf = (offers: FilesOffer[], name: string) => offers.find((offer) => kindOf(offer, name));
export const limitsOf = (say: Say, { kinds }: TakenFiles) => kinds.map(({ extensions, maxBytes }) => `${extensions.map((one) => one.slice(1).toUpperCase()).join(", ")} ${say("do", "up to")} ${megabytes(maxBytes)}`).join(", ");
export const nobodyTakes = (say: Say) => say("Żaden agent nie przyjmuje teraz plików. Sprawdź, czy agent faktur działa.", "No agent takes files now. Check that the invoices agent is running.");

/** Why a file cannot be sent. The page says it before the sending, and the server checks the same. */
export function refusalOf(say: Say, offers: FilesOffer[], { name, size }: { name: string; size: number }): string | null {
  if (!offers.length) return nobodyTakes(say);
  const offer = takerOf(offers, name);
  if (!offer) return `${say("Tego rodzaju pliku nikt nie przyjmuje. Można wysłać", "Nobody takes this kind of file. You can send")}: ${offers.map((one) => limitsOf(say, one)).join("; ")}.`;
  const { maxBytes } = kindOf(offer, name)!;
  if (size > maxBytes) return `${say("Plik jest za duży. Limit to", "The file is too large. The limit is")} ${megabytes(maxBytes)}.`;
  return size ? null : say("Plik jest pusty.", "The file is empty.");
}

const namesOf = (files: FileRef[]) => files.map(({ name }) => name).join(", ");
/** The first words of a conversation, for the list. */
export const titleOf = (text: string, files: FileRef[]) => text || namesOf(files);
/** What was asked for, for the log of tasks. */
export const requestOf = (say: Say, text: string, files: FileRef[]) => [text, files.length && `${say("Pliki", "Files")}: ${namesOf(files)}`].filter(Boolean).join("\n");
