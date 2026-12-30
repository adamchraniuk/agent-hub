import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { checkedByUser } from "@/lib/agent/zoning";
import { type FormEvent, useDeferredValue, useMemo, useState } from "react";
import { editsSince, editText } from "@/lib/edits";
import { designText } from "@/lib/garden/designText";
import { dimensionText } from "@/lib/garden/dimensions";
import { approximatePlants, isApproximate } from "@/lib/garden/looks/approximatePlants";
import { plantList } from "@/lib/garden/plants";
import type { Species } from "@/lib/garden/catalogue";
import type { Moment } from "@/lib/garden/growth";
import { wrongLight } from "@/lib/garden/light";
import { Palette } from "./Palette";
import { PlantPicture, usePictures } from "./PlantPicture";
import { GARDEN_NOT_CHECKED } from "@/lib/rules/garden";
import { PLANT_COLORS } from "./GardenElement";
import type { Project } from "@/lib/project";
import { kindName, named, variantName } from "@/lib/names";
import type { Skill } from "@/lib/skills";
import { type CheckResult, NOT_CHECKED, type RuleResult } from "@/lib/rules/check";
import type { LayoutElement, ParcelCard, Wall } from "@/lib/types";
import { num } from "./api";

const WALLS: [Wall, Both][] = [["front", { pl: "przód", en: "front" }], ["right", { pl: "prawa", en: "right" }], ["back", { pl: "tył", en: "back" }], ["left", { pl: "lewa", en: "left" }]];

interface Props {
  garden: boolean;
  card: ParcelCard;
  moment: Moment | null;
  armed: Species | null;
  onArm: (s: Species | null) => void;
  onPlant: (s: Species, bed: LayoutElement) => void;
  onCount: (id: string, plant: number, by: number) => void;
  skills: Skill[];
  project: Project;
  checks: CheckResult[];
  active: number;
  selected: LayoutElement | null;
  busy: boolean;
  ready: boolean;
  onActive: (i: number) => void;
  onSelect: (id: string) => void;
  onMove: (id: string, change: Partial<LayoutElement>) => void;
  onRemove: (id: string) => void;
  onDownload: (kind: "dxf" | "pdf") => void;
  onUndo: (id: string) => void;
  onRevise: (request: string) => Promise<boolean>;
  onTask: (title: string, about: string) => void;
}

export function LayoutTab({ garden, card, moment, armed, onArm, onPlant, onCount, skills, project, checks, active, selected, busy, ready, onActive, onSelect, onMove, onRemove, onDownload, onUndo, onRevise, onTask }: Props) {
  const say = useSay();
  const language = useLanguage();
  const [request, setRequest] = useState("");
  const plants = garden ? plantList(project.variants[active]?.layout.elements ?? []) : [];
  const pictures = usePictures(plants.map((p) => p.name));
  const placed = useDeferredValue(garden ? project.variants[active]?.layout.elements : undefined);
  const misplaced = useMemo(() => (placed ? wrongLight(card, placed, moment?.years) : []), [card, placed, moment?.years]);
  const check = checks[active];
  const variant = project.variants[active];
  if (!check || !variant) return <section><h2>{say("Układ", "Layout")}</h2><p>{say("Nie ma jeszcze wariantów. Wypełnij zakładkę „Zamierzenie” i wygeneruj układ.", "There are no variants yet. Fill in the “Brief” tab and make a layout.")}</p></section>;
  const failed = check.results.filter((r) => r.status === "fail");
  const verify = check.results.filter((r) => r.status === "verify");
  const passed = check.results.filter((r) => r.status === "pass");
  const edits = editsSince(variant.base, variant.layout.elements);
  const revise = async () => {
    if (await onRevise(request.trim())) setRequest("");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void revise();
  };
  const rule = (r: RuleResult) => (
    <li key={r.id} className={r.status} data-testid={`rule-${r.id}`}>
      <div><strong>{named(r.title)}</strong> <small>{named(r.source)}</small><p>{r.detail}</p></div>
      {r.status === "verify" && <button type="button" onClick={() => onTask(`Sprawdź: ${r.title}`, `${r.source}, ${r.title}`)}>{say("Dodaj zadanie", "Add a task")}</button>}
      {r.status === "fail" && r.elements[0] && <button type="button" onClick={() => onSelect(r.elements[0]!)}>{say("Pokaż", "Show")}</button>}
    </li>
  );
  const field = (key: "x" | "y" | "width" | "depth" | "rotation" | "height", label: string, unit: string) => (
    <label key={key}>{label}<span className="input"><input type="number" step={key === "rotation" ? 0.5 : 0.1} value={selected![key] ?? ""} disabled={busy} aria-label={label}
      onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v) && (key === "x" || key === "y" || key === "rotation" || v > 0)) onMove(selected!.id, { [key]: v }); }} />{unit}</span></label>
  );
  const area = (key: "lawn" | "planted" | "paved" | "roofed") => (c: CheckResult) => `${num(c.metrics.garden?.[key] ?? 0, 1)} m²`;
  const broken: [string, (c: CheckResult) => string] = [say("Naruszone reguły", "Broken rules"), (c) => String(c.results.filter((r) => r.status === "fail").length)];
  const ROWS: [string, (c: CheckResult) => string][] = garden ? [
    [say("Trawnik", "Lawn"), area("lawn")], [say("Rabaty i żywopłoty", "Beds and hedges"), area("planted")], [say("Nawierzchnie", "Paving"), area("paved")], [say("Zadaszenia", "Roofs"), area("roofed")], [say("Zieleń", "Green area"), (c) => `${num(c.metrics.green, 1)}%`], broken,
  ] : [
    [say("Zabudowa", "Coverage"), (c) => `${num(c.metrics.coverage, 1)}%`],
    [say("Intensywność", "Floor area ratio"), (c) => num(c.metrics.floorAreaRatio)],
    [say("Zieleń", "Green area"), (c) => `${num(c.metrics.green, 1)}%`],
    [say("Miejsca postojowe", "Parking spaces"), (c) => `${c.metrics.spaces}${c.metrics.requiredSpaces === null ? "" : ` / ${c.metrics.requiredSpaces}`}`],
    [say("Powierzchnia kondygnacji", "Floor area"), (c) => `${num(c.metrics.grossFloorArea, 0)} m²`],
    broken,
  ];
  return (
    <>
      {edits.length > 0 && (
        <section className="edits" data-testid="edits">
          <h2>{say("Twoje zmiany", "Your changes")}</h2>
          <ul>{edits.map((e) => <li key={e.id}><span><strong>{e.label}</strong> <small>{editText(e)}</small></span><button type="button" disabled={busy} aria-label={say(`Cofnij: ${e.label}`, `Undo: ${e.label}`)} onClick={() => onUndo(e.id)}>{say("Cofnij", "Undo")}</button></li>)}</ul>
          <button type="button" className="primary" disabled={busy || !ready} onClick={() => void revise()}>{busy ? say("Agent pracuje…", "The agent is working…") : say("Dopasuj projekt do moich zmian", "Fit the design to my changes")}</button>
          <p><small>{say("Agent zostawi te zmiany i ułoży resztę wokół nich.", "The agent will keep these changes and arrange the rest around them.")}{request.trim() ? say(" Uwzględni też opis z pola „Zmiany”.", " It will also consider the text in the field “Changes”.") : ""}</small></p>
        </section>
      )}
      <section>
        <h2>{say("Warianty", "Variants")}</h2>
        <table className="compare">
          <thead><tr><td />{project.variants.map((v, i) => <th key={i}><button type="button" className={i === active ? "tab on" : "tab"} aria-pressed={i === active} onClick={() => onActive(i)}>{variantName(v.layout.name, skills)}</button></th>)}</tr></thead>
          <tbody>{ROWS.map(([name, value]) => <tr key={name}><th>{name}</th>{checks.map((c, i) => <td key={i} className={i === active ? "on" : ""}>{value(c)}</td>)}</tr>)}</tbody>
        </table>
        <p>{designText(variant.layout)}</p>
        <p><small>{variant.edited ? say("Zmieniony ręcznie. ", "Changed by hand. ") : ""}{say("Poprawki agenta:", "Corrections by the agent:")} {variant.corrections}.</small></p>
        <div className="row">
          <button type="button" onClick={() => onDownload("dxf")}>{say("Pobierz DXF", "Download DXF")}</button>
          <button type="button" onClick={() => onDownload("pdf")}>{say("Pobierz PDF", "Download PDF")}</button>
        </div>
      </section>
      {garden && <Palette armed={armed} bed={selected && (selected.kind === "bed" || selected.kind === "hedge") ? selected : null} disabled={busy} onArm={onArm} onPlant={onPlant} />}
      {garden && misplaced.length > 0 && (
        <section data-testid="light">
          <h2>{say("Rośliny a słońce", "Plants and sun")}</h2>
          <ul className="light">{misplaced.map((w) => <li key={`${w.id}-${w.name}`}><button type="button" onClick={() => onSelect(w.id)}>{w.name}, {w.label}</button><small>{w.has === "shade" ? say(`Za ciemno: około ${num(w.hours, 0)} h słońca w czerwcu.`, `Too dark: about ${num(w.hours, 0)} h of sun in June.`) : w.has === "half" ? say(`Półcień, około ${num(w.hours, 0)} h słońca w czerwcu.`, `Half shade, about ${num(w.hours, 0)} h of sun in June.`) : say(`Za dużo słońca: około ${num(w.hours, 0)} h w czerwcu.`, `Too much sun: about ${num(w.hours, 0)} h in June.`)}</small></li>)}</ul>
        </section>
      )}
      {garden && (
        <section data-testid="garden-list">
          <h2>{say("Co gdzie stoi", "What stands where")}</h2>
          <ol className="parts">{variant.layout.elements.map((e) => (
            <li key={e.id}><button type="button" className={e.id === selected?.id ? "on" : ""} onClick={() => onSelect(e.id)}><span>{e.label}{e.existing ? say(" (istnieje)", " (exists)") : ""}</span><small>{dimensionText(e)}{e.existing && approximatePlants([e]).length > 0 && say(", wygląd przybliżony", ", approximate look")}</small></button></li>
          ))}</ol>
          <h3>{say("Rośliny do kupienia", "Plants to buy")}</h3>
          <table className="plants"><thead><tr><th>{say("Zdjęcie", "Picture")}</th><th>{say("Roślina", "Plant")}</th><th>{say("Sztuk", "Number")}</th><th>{say("Szer.", "Width")}</th><th>{say("Wys.", "Height")}</th></tr></thead><tbody>{plants.map((p) => (
            <tr key={`${p.name}${p.spread}`}><td><PlantPicture plant={p} picture={pictures.found[p.name]} loading={pictures.pending.includes(p.name)} /></td><td><i className="dot" style={{ background: PLANT_COLORS[[...new Set(plants.map((x) => x.name.toLowerCase()))].indexOf(p.name.toLowerCase()) % PLANT_COLORS.length] }} />{p.name}<br /><small>{p.places.join(", ")}{isApproximate(p) && <span title={say("W 3D ta roślina ma ogólny kształt swojego rodzaju.", "In 3D this plant has the general shape of its kind.")}>{say(" · wygląd przybliżony", " · approximate look")}</span>}</small></td><td>{p.count}</td><td>{num(p.spread, 1)} m</td><td>{num(p.height, 1)} m</td></tr>
          ))}</tbody></table>
        </section>
      )}
      <section>
        <h2>{failed.length ? say(`Naruszone reguły: ${failed.length}`, `Broken rules: ${failed.length}`) : say("Spełnia sprawdzone reguły", "Meets the checked rules")}</h2>
        {!garden && !checkedByUser(project.zoning) && <p className="warn">{project.zoning?.confirmed ? say("Parametry w zakładce „Plan” przyjął agent i nikt ich nie sprawdził.", "The agent accepted the parameters in the “Plan” tab and nobody has checked them.") : say("Parametry w zakładce „Plan” nie są zatwierdzone.", "The parameters in the “Plan” tab are not confirmed.")} {say("Wynik sprawdzenia jest wstępny.", "The result of the check is preliminary.")}</p>}
        <ul className="rules" data-testid="failed">{failed.map(rule)}</ul>
        {verify.length > 0 && <><h3>{say("Do sprawdzenia", "To check")}</h3><ul className="rules">{verify.map(rule)}</ul></>}
        <details><summary>{say("Spełnione", "Met")} ({passed.length})</summary><ul className="rules">{passed.map(rule)}</ul></details>
        <details><summary>{say("Czego aplikacja nie sprawdza", "What the app does not check")}</summary><ul>{(garden ? GARDEN_NOT_CHECKED : NOT_CHECKED)[language].map((t) => <li key={t}>{t}</li>)}</ul></details>
      </section>
      <section>
        <h2>{say("Zmiany", "Changes")}</h2>
        <form onSubmit={submit}>
          <label htmlFor="request">{say("Opisz zmianę słowami", "Describe a change in words")}</label>
          <textarea id="request" rows={2} maxLength={1000} value={request} onChange={(e) => setRequest(e.target.value)} placeholder={garden ? say("np. zamień trampolinę na warzywnik", "e.g. replace the trampoline with a vegetable bed") : say("np. przesuń parking bliżej drogi", "e.g. move the parking closer to the road")} />
          <button type="submit" disabled={busy || !ready || request.trim().length < 3}>{busy ? say("Agent pracuje…", "The agent is working…") : say("Zmień układ", "Change the layout")}</button>
        </form>
        <label htmlFor="element">Element</label>
        <select id="element" value={selected?.id ?? ""} onChange={(e) => onSelect(e.target.value)}>
          <option value="">{say("Wybierz lub kliknij na rysunku", "Choose or click on the drawing")}</option>
          {variant.layout.elements.map((e) => <option key={e.id} value={e.id}>{e.label} ({kindName(e.kind)})</option>)}
        </select>
        {selected && (
          <div className="inspector" data-testid="inspector">
            {field("x", say("Położenie X", "Position X"), "m")}{field("y", say("Położenie Y", "Position Y"), "m")}{field("rotation", say("Obrót", "Rotation"), "°")}{field("width", say("Szerokość", "Width"), "m")}{field("depth", say("Głębokość", "Depth"), "m")}
            {["building", "carport", "gazebo", "shed"].includes(selected.kind) && field("height", say("Wysokość", "Height"), "m")}
            {(selected.kind === "bed" || selected.kind === "hedge") && <ul className="counts">{(selected.plants ?? []).map((p, i) => <li key={`${p.name}-${i}`}><span>{p.name}</span><button type="button" disabled={busy} aria-label={say(`Mniej: ${p.name}`, `Fewer: ${p.name}`)} onClick={() => onCount(selected.id, i, -1)}>−</button><strong>{p.count}</strong><button type="button" disabled={busy || p.count >= 300} aria-label={say(`Więcej: ${p.name}`, `More: ${p.name}`)} onClick={() => onCount(selected.id, i, 1)}>+</button></li>)}</ul>}
            <button type="button" className="remove" disabled={busy} onClick={() => onRemove(selected.id)} title={say("Klawisz Backspace lub Delete", "Backspace or Delete key")}>{say("Usuń element", "Remove the element")}</button>
            {selected.kind === "building" && <fieldset disabled={busy}><legend>{say("Ściany z oknami lub drzwiami", "Walls with windows or doors")}</legend>{WALLS.map(([w, name]) => {
              const on = (selected.openings ?? []).includes(w);
              return <label key={w}><input type="checkbox" checked={on} onChange={() => onMove(selected.id, { openings: on ? selected.openings!.filter((x) => x !== w) : [...(selected.openings ?? []), w] })} /> {name[language]}</label>;
            })}</fieldset>}
          </div>
        )}
      </section>
    </>
  );
}
