import { useSay } from "language/react";
import { Icon } from "ui/react";
import type { Piece } from "@/lib/garden/pieces/piece";
import { PieceGallery } from "./PieceGallery";

interface Props {
  armed: Piece | null;
  disabled: boolean;
  onArm: (p: Piece | null, byKey: boolean) => void;
  onClose: () => void;
}

export function PiecePalette({ armed, disabled, onArm, onClose }: Props) {
  const say = useSay();
  return (
    <section className="tray" data-testid="piece-palette" aria-label={say("Dodaj wyposażenie", "Add furnishings")}>
      <PieceGallery chosen={armed?.id ?? null} disabled={disabled} onChoose={(p, byKey) => onArm(armed?.id === p.id ? null : p, byKey)} onDrag={() => onArm(null, false)}>
        <small className="hint">{say("Przeciągnij na rysunek albo wybierz i wskaż miejsce. Rozmiar jest prawdziwy.", "Drag onto the drawing, or choose one and then the place. The size is real.")}</small>
        <button type="button" className="s shut push" aria-label={say("Zamknij wyposażenie", "Close the furnishings")} onClick={onClose}><Icon name="close" /></button>
      </PieceGallery>
    </section>
  );
}
