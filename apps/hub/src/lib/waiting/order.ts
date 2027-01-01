import { WAITING_KINDS, type WaitingThing } from "../contract";

/** What one source has said: the hub itself or an agent. `things` stay from its last answer while it is silent. */
export interface Part {
  things: WaitingThing[] | null;
  silent: boolean;
}

/** By kind, and in one kind the oldest first. One whose age nobody knows comes after the others. */
export const inOrder = (things: WaitingThing[]): WaitingThing[] =>
  [...things].sort((a, b) => WAITING_KINDS.indexOf(a.kind) - WAITING_KINDS.indexOf(b.kind) || (a.since === b.since ? 0 : a.since === null ? 1 : b.since === null ? -1 : Date.parse(a.since) - Date.parse(b.since)));

/** One list from all the sources, however many there are. `complete`: each of them has answered, so a full number may be said. */
export const joined = (parts: Part[]) => ({
  things: inOrder(parts.flatMap(({ things }) => things ?? [])),
  complete: parts.every(({ things, silent }) => things !== null && !silent),
  asking: parts.some(({ things, silent }) => things === null && !silent),
});
