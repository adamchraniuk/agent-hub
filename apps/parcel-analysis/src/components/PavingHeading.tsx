import { useSay } from "language/react";
import { plotArea } from "@/lib/card";
import { enoughGreen, greenLimit, groundOf } from "@/lib/rules/garden";
import type { LayoutElement, ParcelCard, Zoning } from "@/lib/types";
import { num } from "./api";
import type { Paving } from "./usePaving";

export function pavingNumbers(card: ParcelCard, zoning: Zoning, elements: LayoutElement[]) {
  const { paved, green } = groundOf(card, elements);
  const limit = greenLimit(card, zoning);
  return { paved, green, plot: plotArea(card), limit, enough: !limit || enoughGreen(card, green, limit) };
}
export type PavingNumbers = ReturnType<typeof pavingNumbers>;

/** What the drawn paving leaves, and what to do next. */
export function PavingHeading({ paving, numbers }: { paving: Paving; numbers: PavingNumbers }) {
  const say = useSay();
  const { paved, green, limit, enough } = numbers;
  const over = limit ? limit.area - green : 0;
  const metres = (v: number) => num(Math.max(0, v), 1);
  const count = paving.draft.length;
  const answer = !limit ? say(`Kostka zajmuje ${metres(paved)} m²`, `Paving takes ${metres(paved)} m²`)
    : enough ? say(`Zmieści się jeszcze ${metres(-over)} m² kostki`, `There is room for ${metres(-over)} m² more paving`)
    : over > paved ? say(`Brakuje ${metres(over)} m² zieleni`, `${metres(over)} m² of green area is missing`)
    : say(`Za dużo kostki o ${metres(over)} m²`, `${metres(over)} m² too much paving`);
  const hint = paving.mode === "fix"
    ? paving.element ? say("Przeciągnij narożnik. Plus na boku dodaje nowy.", "Drag a corner. A plus on a side adds one.") : say("Kliknij kostkę, żeby ją poprawić.", "Click paving to correct it.")
    : paving.mode === "path"
      ? count < 2 ? say("Klikaj po kolei miejsca, przez które idzie ścieżka.", "Click the places that the path goes through, one by one.") : say("Klikaj dalej. Kliknij jeszcze raz ostatni punkt, żeby zakończyć.", "Go on clicking. Click the last point again to finish.")
      : count < 3 ? say("Klikaj narożniki po kolei.", "Click the corners one by one.") : say("Klikaj dalej. Kliknij pierwszy narożnik, żeby zamknąć kształt.", "Go on clicking. Click the first corner to close the shape.");
  return (
    <div className="headline" data-testid="headline">
      <div>
        <h2 className={enough ? undefined : "over"}>{answer}</h2>
        <p>{hint}</p>
      </div>
      <p className="vh" role="status">{paving.told}</p>
    </div>
  );
}
