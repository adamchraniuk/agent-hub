import { say } from "language";
import type { LayoutElement } from "../../types";
import { chosenPiece } from "./known";

/** The label, and what it is when the label does not say it. */
export function pieceTitle(e: LayoutElement): string {
  const name = chosenPiece(e)?.name;
  return !name || [name.pl, name.en].some((n) => e.label.toLowerCase().includes(n.toLowerCase())) ? e.label : `${e.label} (${say(name.pl, name.en)})`;
}
