import { checkedByUser } from "@/lib/agent/zoning";
import { type FormEvent, useState } from "react";
import { editsSince, editText } from "@/lib/edits";
import { sizeText } from "@/lib/garden/labels";
import { plantList } from "@/lib/garden/plants";
import { PlantPicture, usePictures } from "./PlantPicture";
import { GARDEN_NOT_CHECKED } from "@/lib/rules/garden";
import { PLANT_COLORS } from "./GardenElement";
import type { Project } from "@/lib/project";
import { type CheckResult, KIND_NAMES, NOT_CHECKED, type RuleResult } from "@/lib/rules/check";
import type { LayoutElement, Wall } from "@/lib/types";
import { num } from "./api";

const WALLS: [Wall, string][] = [["front", "przód"], ["right", "prawa"], ["back", "tył"], ["left", "lewa"]];

interface Props {
  garden: boolean;
  parcelId: string;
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
  onUndo: (id: string) => void;
  onRevise: (request: string) => Promise<boolean>;
  onTask: (title: string, about: string) => void;
}

export function LayoutTab({ garden, parcelId, project, checks, active, selected, busy, ready, onActive, onSelect, onMove, onRemove, onUndo, onRevise, onTask }: Props) {
  const [request, setRequest] = useState("");
  const plants = garden ? plantList(project.variants[active]?.layout.elements ?? []) : [];
  const pictures = usePictures(plants.map((p) => p.name));
  const check = checks[active];
  const variant = project.variants[active];
  if (!check || !variant) return <section><h2>Układ</h2><p>Nie ma jeszcze wariantów. Wypełnij zakładkę „Zamierzenie” i wygeneruj układ.</p></section>;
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
      <div><strong>{r.title}</strong> <small>{r.source}</small><p>{r.detail}</p></div>
      {r.status === "verify" && <button type="button" onClick={() => onTask(`Sprawdź: ${r.title}`, `${r.source}, ${r.title}`)}>Dodaj zadanie</button>}
      {r.status === "fail" && r.elements[0] && <button type="button" onClick={() => onSelect(r.elements[0]!)}>Pokaż</button>}
    </li>
  );
  const field = (key: "x" | "y" | "width" | "depth" | "rotation" | "height", label: string, unit: string) => (
    <label key={key}>{label}<span className="input"><input type="number" step={key === "rotation" ? 0.5 : 0.1} value={selected![key] ?? ""} disabled={busy} aria-label={label}
      onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v) && (key === "x" || key === "y" || key === "rotation" || v > 0)) onMove(selected!.id, { [key]: v }); }} />{unit}</span></label>
  );
  const area = (key: "lawn" | "planted" | "paved" | "roofed") => (c: CheckResult) => `${num(c.metrics.garden?.[key] ?? 0, 1)} m²`;
  const broken: [string, (c: CheckResult) => string] = ["Naruszone reguły", (c) => String(c.results.filter((r) => r.status === "fail").length)];
  const ROWS: [string, (c: CheckResult) => string][] = garden ? [
    ["Trawnik", area("lawn")], ["Rabaty i żywopłoty", area("planted")], ["Nawierzchnie", area("paved")], ["Zadaszenia", area("roofed")], ["Zieleń", (c) => `${num(c.metrics.green, 1)}%`], broken,
  ] : [
    ["Zabudowa", (c) => `${num(c.metrics.coverage, 1)}%`],
    ["Intensywność", (c) => num(c.metrics.floorAreaRatio)],
    ["Zieleń", (c) => `${num(c.metrics.green, 1)}%`],
    ["Miejsca postojowe", (c) => `${c.metrics.spaces}${c.metrics.requiredSpaces === null ? "" : ` / ${c.metrics.requiredSpaces}`}`],
    ["Powierzchnia kondygnacji", (c) => `${num(c.metrics.grossFloorArea, 0)} m²`],
    broken,
  ];
  return (
    <>
      {edits.length > 0 && (
        <section className="edits" data-testid="edits">
          <h2>Twoje zmiany</h2>
          <ul>{edits.map((e) => <li key={e.id}><span><strong>{e.label}</strong> <small>{editText(e)}</small></span><button type="button" disabled={busy} aria-label={`Cofnij: ${e.label}`} onClick={() => onUndo(e.id)}>Cofnij</button></li>)}</ul>
          <button type="button" className="primary" disabled={busy || !ready} onClick={() => void revise()}>{busy ? "Agent pracuje…" : "Dopasuj projekt do moich zmian"}</button>
          <p><small>Agent zostawi te zmiany i ułoży resztę wokół nich.{request.trim() ? " Uwzględni też opis z pola „Zmiany”." : ""}</small></p>
        </section>
      )}
      <section>
        <h2>Warianty</h2>
        <table className="compare">
          <thead><tr><td />{project.variants.map((v, i) => <th key={i}><button type="button" className={i === active ? "tab on" : "tab"} aria-pressed={i === active} onClick={() => onActive(i)}>{v.layout.name}</button></th>)}</tr></thead>
          <tbody>{ROWS.map(([name, value]) => <tr key={name}><th>{name}</th>{checks.map((c, i) => <td key={i} className={i === active ? "on" : ""}>{value(c)}</td>)}</tr>)}</tbody>
        </table>
        <p>{variant.layout.rationale}</p>
        <p><small>{variant.edited ? "Zmieniony ręcznie. " : ""}Poprawki agenta: {variant.corrections}.</small></p>
        <div className="row">
          <a className="button" href={`/api/export/dxf?id=${encodeURIComponent(parcelId)}&variant=${active}`}>Pobierz DXF</a>
          <a className="button" href={`/api/export/pdf?id=${encodeURIComponent(parcelId)}&variant=${active}`}>Pobierz PDF</a>
        </div>
      </section>
      {garden && (
        <section data-testid="garden-list">
          <h2>Co gdzie stoi</h2>
          <ol className="parts">{variant.layout.elements.map((e) => (
            <li key={e.id}><button type="button" className={e.id === selected?.id ? "on" : ""} onClick={() => onSelect(e.id)}><span>{e.label}{e.existing ? " (istnieje)" : ""}</span><small>{sizeText(e)}</small></button></li>
          ))}</ol>
          <h3>Rośliny do kupienia</h3>
          <table className="plants"><thead><tr><th>Zdjęcie</th><th>Roślina</th><th>Sztuk</th><th>Szer.</th><th>Wys.</th></tr></thead><tbody>{plants.map((p) => (
            <tr key={`${p.name}${p.spread}`}><td><PlantPicture plant={p} picture={pictures.found[p.name]} loading={pictures.pending.includes(p.name)} /></td><td><i className="dot" style={{ background: PLANT_COLORS[[...new Set(plants.map((x) => x.name.toLowerCase()))].indexOf(p.name.toLowerCase()) % PLANT_COLORS.length] }} />{p.name}<br /><small>{p.places.join(", ")}</small></td><td>{p.count}</td><td>{num(p.spread, 1)} m</td><td>{num(p.height, 1)} m</td></tr>
          ))}</tbody></table>
        </section>
      )}
      <section>
        <h2>{failed.length ? `Naruszone reguły: ${failed.length}` : "Spełnia sprawdzone reguły"}</h2>
        {!garden && !checkedByUser(project.zoning) && <p className="warn">Parametry w zakładce „Plan” {project.zoning?.confirmed ? "przyjął agent i nikt ich nie sprawdził" : "nie są zatwierdzone"}. Wynik sprawdzenia jest wstępny.</p>}
        <ul className="rules" data-testid="failed">{failed.map(rule)}</ul>
        {verify.length > 0 && <><h3>Do sprawdzenia</h3><ul className="rules">{verify.map(rule)}</ul></>}
        <details><summary>Spełnione ({passed.length})</summary><ul className="rules">{passed.map(rule)}</ul></details>
        <details><summary>Czego aplikacja nie sprawdza</summary><ul>{(garden ? GARDEN_NOT_CHECKED : NOT_CHECKED).map((t) => <li key={t}>{t}</li>)}</ul></details>
      </section>
      <section>
        <h2>Zmiany</h2>
        <form onSubmit={submit}>
          <label htmlFor="request">Opisz zmianę słowami</label>
          <textarea id="request" rows={2} maxLength={1000} value={request} onChange={(e) => setRequest(e.target.value)} placeholder={garden ? "np. zamień trampolinę na warzywnik" : "np. przesuń parking bliżej drogi"} />
          <button type="submit" disabled={busy || !ready || request.trim().length < 3}>{busy ? "Agent pracuje…" : "Zmień układ"}</button>
        </form>
        <label htmlFor="element">Element</label>
        <select id="element" value={selected?.id ?? ""} onChange={(e) => onSelect(e.target.value)}>
          <option value="">Wybierz lub kliknij na rysunku</option>
          {variant.layout.elements.map((e) => <option key={e.id} value={e.id}>{e.label} ({KIND_NAMES[e.kind]})</option>)}
        </select>
        {selected && (
          <div className="inspector" data-testid="inspector">
            {field("x", "Położenie X", "m")}{field("y", "Położenie Y", "m")}{field("rotation", "Obrót", "°")}{field("width", "Szerokość", "m")}{field("depth", "Głębokość", "m")}
            {selected.kind === "building" && field("height", "Wysokość", "m")}
            <button type="button" className="remove" disabled={busy} onClick={() => onRemove(selected.id)} title="Klawisz Backspace lub Delete">Usuń element</button>
            {selected.kind === "building" && <fieldset disabled={busy}><legend>Ściany z oknami lub drzwiami</legend>{WALLS.map(([w, name]) => {
              const on = (selected.openings ?? []).includes(w);
              return <label key={w}><input type="checkbox" checked={on} onChange={() => onMove(selected.id, { openings: on ? selected.openings!.filter((x) => x !== w) : [...(selected.openings ?? []), w] })} /> {name}</label>;
            })}</fieldset>}
          </div>
        )}
      </section>
    </>
  );
}
