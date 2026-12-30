import { useLanguage, useSay } from "language/react";
import { memo, useEffect, useRef, useState } from "react";
import { type Form, knownSpecies, type Light, type Species } from "@/lib/garden/catalogue";
import { checkedLook } from "@/lib/garden/looks/settings";
import type { PlantPhoto } from "@/lib/server/pictures";
import type { LayoutElement } from "@/lib/types";
import { num } from "./api";
import { LookOnTile, useStudio } from "./LookPicture";
import type { LookStudio } from "./lookStudio";
import { photoSrc, usePictures } from "./PlantPicture";
import { Icon } from "ui/react";

export const PLANT_DRAG = "application/x-plant";

/** Tiles this close to the visible part of the list are drawn before they are scrolled to. */
const AHEAD = "150px";

interface TileProps {
  species: Species;
  name: string;
  /** Undefined until the first answer. */
  photo: PlantPhoto | null | undefined;
  studio: LookStudio | null | false;
  onDraw: (needed: true) => void;
}

const TilePicture = memo(function TilePicture({ species, name, photo, studio, onDraw }: TileProps) {
  const [broken, setBroken] = useState(false);
  const [near, setNear] = useState(false);
  const place = useRef<HTMLElement>(null);
  const drawn = photo === null || broken;
  useEffect(() => {
    const here = place.current;
    if (!drawn || near || !here) return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setNear(true);
      onDraw(true);
    }, { root: here.closest(".palette"), rootMargin: AHEAD });
    seen.observe(here);
    return () => seen.disconnect();
  }, [drawn, near, onDraw]);
  if (photo && !broken) return <img src={photoSrc(name, photo)} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />;
  if (drawn && near && studio !== false) return <LookOnTile studio={studio} species={species} />;
  return <i ref={place} style={studio === false && drawn ? { background: species.bloom?.[2] ?? species.leaf } : undefined} />;
}, (a, b) => a.name === b.name && a.photo === b.photo && a.studio === b.studio && (a.species === b.species || JSON.stringify(a.species) === JSON.stringify(b.species)));

interface Props {
  armed: Species | null;
  bed: LayoutElement | null;
  disabled: boolean;
  /** `byKey`: chosen without a pointer, so the place is chosen with the keyboard too. */
  onArm: (s: Species | null, byKey: boolean) => void;
  onPlant: (s: Species, bed: LayoutElement) => void;
  onClose: () => void;
}

export function Palette({ armed, bed, disabled, onArm, onPlant, onClose }: Props) {
  const say = useSay();
  const language = useLanguage();
  const [form, setForm] = useState<Form | "all">("all");
  const [light, setLight] = useState<Light | "all">("all");
  const offered = knownSpecies().filter((s) => !s.hidden);
  const shown = offered.filter((s) => (form === "all" || s.form === form) && (light === "all" || s.light.includes(light)));
  const pictures = usePictures(offered.map((s) => s.name[language]));
  const [drawing, setDrawing] = useState(false);
  const studio = useStudio(drawing);
  const bloom = (s: Species) => s.bloom ? say(`kwitnie ${s.bloom[0]}–${s.bloom[1]}`, `flowers in months ${s.bloom[0]}–${s.bloom[1]}`) : s.evergreen ? say("zimozielona", "evergreen") : "";
  return (
    <section className="tray" data-testid="palette" aria-label={say("Dodaj rośliny", "Add plants")}>
      <div className="row">
        <h3>{say("Dodaj rośliny", "Add plants")}</h3>
        <select aria-label={say("Rodzaj", "Kind")} value={form} onChange={(e) => setForm(e.target.value as Form | "all")}>
          <option value="all">{say("Wszystkie", "All")}</option><option value="tree">{say("Drzewa", "Trees")}</option><option value="shrub">{say("Krzewy", "Shrubs")}</option><option value="perennial">{say("Byliny", "Perennials")}</option><option value="grass">{say("Trawy", "Grasses")}</option>
        </select>
        <select aria-label={say("Stanowisko", "Light")} value={light} onChange={(e) => setLight(e.target.value as Light | "all")}>
          <option value="all">{say("Każde stanowisko", "Any light")}</option><option value="sun">{say("Słońce", "Sun")}</option><option value="half">{say("Półcień", "Half shade")}</option><option value="shade">{say("Cień", "Shade")}</option>
        </select>
        {bed && armed && armed.form !== "tree" && <button type="button" className="main" disabled={disabled} onClick={() => onPlant(armed, bed)}>{say(`Posadź w: ${bed.label}`, `Plant in: ${bed.label}`)}</button>}
        <small className="hint">{say("Przeciągnij na rysunek albo wybierz i wskaż miejsce. Liczbę sztuk i odstępy dobiera aplikacja.", "Drag onto the drawing, or choose one and then the place. The app sets the number and the spacing.")}</small>
        <button type="button" className="s shut push" aria-label={say("Zamknij rośliny", "Close the plants")} onClick={onClose}><Icon name="close" /></button>
      </div>
      <ul className="palette">
        {shown.map((s) => (
          <li key={s.id}>
            <button type="button" draggable={!disabled} disabled={disabled} aria-pressed={armed?.id === s.id} title={s.latin}
              onClick={(e) => onArm(armed?.id === s.id ? null : s, e.detail === 0)}
              onDragStart={(e) => { e.dataTransfer.setData(PLANT_DRAG, s.id); e.dataTransfer.effectAllowed = "copy"; onArm(null, false); }}>
              <TilePicture species={s} name={s.name[language]} photo={pictures.first[s.name[language]]} studio={studio} onDraw={setDrawing} />
              <span>{s.name[language]}</span>
              <small>{num(s.spread, 1)} × {num(s.height, 1)} m{bloom(s) && `, ${bloom(s)}`}{pictures.first[s.name[language]] === null && !checkedLook(s.look) && say(", wygląd przybliżony", ", approximate look")}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
