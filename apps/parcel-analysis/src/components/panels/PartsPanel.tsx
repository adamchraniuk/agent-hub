import { useSay } from "language/react";
import { designText } from "@/lib/garden/designText";
import { dimensionText } from "@/lib/garden/dimensions";
import { approximatePlants, isApproximate } from "@/lib/garden/looks/approximatePlants";
import { pieceTitle } from "@/lib/garden/pieces/names";
import { plantList } from "@/lib/garden/plants";
import type { Variant } from "@/lib/project";
import { num } from "../api";
import { PLANT_COLORS } from "../GardenElement";
import { PlantPicture, usePictures } from "../PlantPicture";

interface Props {
  garden: boolean;
  variant: Variant;
  selected: string | null;
  onSelect: (id: string) => void;
}

export function PartsPanel({ garden, variant, selected, onSelect }: Props) {
  const say = useSay();
  const plants = garden ? plantList(variant.layout.elements) : [];
  const pictures = usePictures(plants.map((p) => p.name));
  const kinds = [...new Set(plants.map((p) => p.name.toLowerCase()))];
  return (
    <div data-testid="garden-list">
      <ol className="parts">{variant.layout.elements.map((e) => (
        <li key={e.id}><button type="button" aria-current={e.id === selected || undefined} onClick={() => onSelect(e.id)}><span>{pieceTitle(e)}{e.existing ? say(" (istnieje)", " (exists)") : ""}</span><small>{dimensionText(e)}{e.existing && approximatePlants([e]).length > 0 && say(", wygląd przybliżony", ", approximate look")}</small></button></li>
      ))}</ol>
      {plants.length > 0 && (
        <>
          <h3>{say("Rośliny do kupienia", "Plants to buy")}</h3>
          <table className="plants"><thead className="vh"><tr><th>{say("Zdjęcie", "Picture")}</th><th>{say("Roślina", "Plant")}</th><th>{say("Sztuk", "Number")}</th></tr></thead><tbody>{plants.map((p) => (
            <tr key={`${p.name}${p.spread}`}>
              <td><PlantPicture plant={p} picture={pictures.found[p.name]} loading={pictures.pending.includes(p.name)} /></td>
              <td><i className="dot" style={{ background: PLANT_COLORS[kinds.indexOf(p.name.toLowerCase()) % PLANT_COLORS.length] }} />{p.name}<small>{num(p.spread, 1)} × {num(p.height, 1)} m, {p.places.join(", ")}{isApproximate(p) && <span title={say("W 3D ta roślina ma ogólny kształt swojego rodzaju.", "In 3D this plant has the general shape of its kind.")}>{say(" · wygląd przybliżony", " · approximate look")}</span>}</small></td>
              <td className="num">{p.count} {say("szt.", "pcs")}</td>
            </tr>
          ))}</tbody></table>
        </>
      )}
      <p className="about">{designText(variant.layout)}</p>
      <p><small>{variant.edited ? say("Zmieniony ręcznie. ", "Changed by hand. ") : ""}{say("Poprawki agenta:", "Corrections by the agent:")} {variant.corrections}.</small></p>
    </div>
  );
}
