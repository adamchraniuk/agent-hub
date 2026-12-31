import type { Say } from "language";
import type { AgentId, FileRef, FilesOffer, TakenFiles } from "./contract";

const extensionOf = (name: string) => /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? "";
const megabytes = (bytes: number) => `${bytes / 1_000_000} MB`;
const kindOf = ({ kinds }: TakenFiles, name: string) => kinds.find(({ extensions }) => extensions.includes(extensionOf(name)));

const takersOf = (offers: FilesOffer[], name: string) => offers.filter((offer) => kindOf(offer, name));
/** Agents that take the same kinds are not listed twice. */
export const limitsOf = (say: Say, ...takers: TakenFiles[]) => [...new Set(takers.flatMap(({ kinds }) => kinds.map(({ extensions, maxBytes }) => `${extensions.map((one) => one.slice(1).toUpperCase()).join(", ")} ${say("do", "up to")} ${megabytes(maxBytes)}`)))].join(", ");
export const mostAtOnce = (offers: TakenFiles[]) => Math.max(0, ...offers.map(({ atOnce }) => atOnce));
export const nobodyTakes = (say: Say) => say("Żaden agent nie przyjmuje teraz plików. Sprawdź, czy agenci faktur i działek działają.", "No agent takes files now. Check that the agents for invoices and plots are running.");

/** Why a file cannot be sent, to any of these agents. The page says it before the sending, and the server checks the same. */
export function refusalOf(say: Say, offers: FilesOffer[], { name, size }: { name: string; size: number }): string | null {
  if (!offers.length) return nobodyTakes(say);
  const takers = takersOf(offers, name);
  if (!takers.length) return `${say("Tego rodzaju pliku nikt nie przyjmuje. Można wysłać", "Nobody takes this kind of file. You can send")}: ${limitsOf(say, ...offers)}.`;
  const maxBytes = Math.max(...takers.map((offer) => kindOf(offer, name)!.maxBytes));
  if (size > maxBytes) return `${say("Plik jest za duży. Limit to", "The file is too large. The limit is")} ${megabytes(maxBytes)}.`;
  return size ? null : say("Plik jest pusty.", "The file is empty.");
}

const namesOf = (files: FileRef[]) => files.map(({ name }) => name).join(", ");
/** The first words of a conversation, for the list. */
export const titleOf = (text: string, files: FileRef[]) => text || namesOf(files);
/** What was asked for, for the log of tasks. */
export const requestOf = (say: Say, text: string, files: FileRef[]) => [text, files.length && `${say("Pliki", "Files")}: ${namesOf(files)}`].filter(Boolean).join("\n");

/** Names of files are short and often without Polish letters. */
const NAMES: Partial<Record<AgentId, RegExp>> = {
  invoices: /faktur|invoice|rachun|paragon|(?<!\p{L})(?:fv|fvat|fs|ksef)(?!\p{L})/iu,
  parcel: /dzia[łl]k|(?<!\p{L})wypis(?:u|em|ie|y|ów)?(?!\p{L})|wyrys|(?<!\p{L})(?:map[aęy]|mdcp|plot|parcel)(?!\p{L})|geodez|ewidenc|zagospodarowani/iu,
};

const AGENTS = Object.keys(NAMES) as AgentId[];

/** What tells which agent the files are for, the strongest first. */
export interface Hints {
  /** Chosen by hand, or the agent in whose window the files are. */
  chosen?: AgentId;
  /** The agent that the words of the message fit. */
  worded?: AgentId | null;
  /** Whose screen is open, or who answered last. */
  present?: AgentId | null;
}
const namedIn = (names: string[]) => {
  const fit = AGENTS.filter((id) => names.some((name) => NAMES[id]!.test(name)));
  return fit.length === 1 ? fit[0]! : null;
};
/** The agent for whom the files seem to be, when it does not take files now. They must not go to another one instead: a document of a plot names its owners. */
export function silentFor(offers: FilesOffer[], names: string[], { chosen, worded, present }: Hints): AgentId | null {
  const wanted = [chosen, worded, namedIn(names), present].find((id) => id && AGENTS.includes(id));
  return wanted && !names.some((name) => extensionOf(name) === ".xml") && !offers.some(({ agentId }) => agentId === wanted) ? wanted : null;
}
/** The agents that may get the files. More than one when nothing tells which, and then the person has to say. */
export function takersFor(offers: FilesOffer[], names: string[], { chosen, worded, present }: Hints): AgentId[] {
  const takers = offers.filter((offer) => names.every((name) => kindOf(offer, name))).map(({ agentId }) => agentId);
  if (takers.length < 2) return takers;
  const sure = [chosen, worded, namedIn(names), present].find((id) => id && takers.includes(id));
  return sure ? [sure] : takers;
}
