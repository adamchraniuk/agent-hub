import { useLanguage, useSay } from "language/react";
import { useState } from "react";
import { type Form, knownSpecies, type Light, type Species } from "@/lib/garden/catalogue";
import type { LayoutElement } from "@/lib/types";
import { num } from "./api";
import { photoSrc, usePictures } from "./PlantPicture";

export const PLANT_DRAG = "application/x-plant";

interface Props {
  armed: Species | null;
  bed: LayoutElement | null;
  disabled: boolean;
  onArm: (s: Species | null) => void;
  onPlant: (s: Species, bed: LayoutElement) => void;
}

export function Palette({ armed, bed, disabled, onArm, onPlant }: Props) {
  const say = useSay();
  const language = useLanguage();
  const [form, setForm] = useState<Form | "all">("all");
  const [light, setLight] = useState<Light | "all">("all");
  const offered = knownSpecies().filter((s) => !s.hidden);
  const shown = offered.filter((s) => (form === "all" || s.form === form) && (light === "all" || s.light.includes(light)));
  const pictures = usePictures(offered.map((s) => s.name[language]));
  const bloom = (s: Species) => s.bloom ? say(`kwitnie ${s.bloom[0]}–${s.bloom[1]}`, `flowers in months ${s.bloom[0]}–${s.bloom[1]}`) : s.evergreen ? say("zimozielona", "evergreen") : "";
  return (
    <section data-testid="palette">
      <h2>{say("Dodaj rośliny", "Add plants")}</h2>
      <p><small>{say("Przeciągnij zdjęcie na rysunek albo kliknij je i wskaż miejsce. Liczbę sztuk i odstępy dobiera aplikacja.", "Drag a picture onto the drawing, or click it and then the place. The app sets the number and the spacing.")}</small></p>
      <div className="row">
        <select aria-label={say("Rodzaj", "Kind")} value={form} onChange={(e) => setForm(e.target.value as Form | "all")}>
          <option value="all">{say("Wszystkie", "All")}</option><option value="tree">{say("Drzewa", "Trees")}</option><option value="shrub">{say("Krzewy", "Shrubs")}</option><option value="perennial">{say("Byliny", "Perennials")}</option><option value="grass">{say("Trawy", "Grasses")}</option>
        </select>
        <select aria-label={say("Stanowisko", "Light")} value={light} onChange={(e) => setLight(e.target.value as Light | "all")}>
          <option value="all">{say("Każde stanowisko", "Any light")}</option><option value="sun">{say("Słońce", "Sun")}</option><option value="half">{say("Półcień", "Half shade")}</option><option value="shade">{say("Cień", "Shade")}</option>
        </select>
        {bed && armed && armed.form !== "tree" && <button type="button" className="primary" disabled={disabled} onClick={() => onPlant(armed, bed)}>{say(`Posadź w: ${bed.label}`, `Plant in: ${bed.label}`)}</button>}
      </div>
      <ul className="palette">
        {shown.map((s) => (
          <li key={s.id}>
            <button type="button" draggable={!disabled} disabled={disabled} aria-pressed={armed?.id === s.id} className={armed?.id === s.id ? "on" : ""} title={s.latin}
              onClick={() => onArm(armed?.id === s.id ? null : s)}
              onDragStart={(e) => { e.dataTransfer.setData(PLANT_DRAG, s.id); e.dataTransfer.effectAllowed = "copy"; onArm(null); }}>
              {pictures.found[s.name[language]] ? <img src={photoSrc(s.name[language], pictures.found[s.name[language]]!)} alt="" loading="lazy" draggable={false} /> : <i style={{ background: s.bloom?.[2] ?? s.leaf }} />}
              <span>{s.name[language]}</span>
              <small>{num(s.spread, 1)} × {num(s.height, 1)} m{bloom(s) && `, ${bloom(s)}`}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
