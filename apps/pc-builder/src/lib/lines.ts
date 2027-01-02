import { say } from "language";
import type { PcLine } from "pc-drawing";
import { isOwned, partOf } from "./catalog";
import { zl } from "./rules";
import { type Build, type Kind, kindName, KINDS, type Part } from "./types";

/** What a drawing needs to know of a part. */
function factsOf(kind: Kind, part: Part | undefined, build: Build): Pick<PcLine, "part" | "size" | "shape"> {
  const facts = (size: number | null, shape: string | null = null) => ({ part: kind, size, shape });
  switch (part?.kind) {
    case "cpu": return facts(null, !build.cooler && part.coolerIncluded ? "boxed" : null);
    case "gpu": return facts(part.length);
    case "cooler": return facts(part.height);
    case "ram": return facts(part.modules);
    case "storage": return facts(null, part.slot);
    case "motherboard": case "psu": return facts(null, part.format);
    case "case": return facts(null, part.small ? "small" : null);
    default: return facts(null);
  }
}

/** The parts of a build in words, with the facts for its drawing. */
export const linesOf = (catalog: Part[], build: Build, reasons: Partial<Record<Kind, string>>): PcLine[] => KINDS.flatMap((kind) => {
  const slot = build[kind];
  if (!slot) return [];
  const part = partOf(catalog, kind, slot);
  return [{ kind: kindName(kind), name: part?.name ?? say("część spoza katalogu", "a part outside the catalogue"), reason: reasons[kind] ?? "", price: isOwned(slot) ? say("już masz", "you have it") : part?.price ? zl(part.price) : say("brak ceny", "no price"), ...factsOf(kind, part, build) }];
});
