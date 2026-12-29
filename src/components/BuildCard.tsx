import { useMemo, useState } from "react";
import { PriceSource } from "./PriceSource";
import type { MyPrice } from "./storage";
import { cost, isOwned, partOf } from "@/lib/catalog";
import { checkBuild, NOT_CHECKED, type Result, zl } from "@/lib/rules";
import type { Minimums } from "@/lib/skills";
import { type Build, type Kind, KIND_NAMES, KINDS, type Needs, type Part } from "@/lib/types";

export interface Shown {
  name: string;
  build: Build;
  /** The build as the agent returned it. */
  base: Build;
  /** Kinds that the user decided. The agent leaves them alone. */
  pins: Kind[];
  reasons: Partial<Record<Kind, string>>;
  summary: string;
  corrections: number;
}

interface Props {
  catalog: Part[];
  sample?: boolean;
  mine: Record<string, MyPrice>;
  onPrice: (id: string, price: number | null) => void;
  shown: Shown;
  needs: Needs;
  minimums: Minimums;
  busy: boolean;
  working: boolean;
  ready: boolean;
  onChange: (shown: Shown) => void;
  onRevise: (request: string) => Promise<boolean>;
}

const same = (a: Build[Kind], b: Build[Kind]) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function BuildCard({ catalog, sample, mine, onPrice, shown, needs, minimums, busy, working, ready, onChange, onRevise }: Props) {
  const [request, setRequest] = useState("");
  const [copied, setCopied] = useState("");
  const { build, base, pins } = shown;
  const results = useMemo(() => checkBuild(catalog, build, needs, minimums), [catalog, build, needs, minimums]);
  const total = cost(catalog, build);
  const bought = KINDS.filter((k) => build[k] && !isOwned(build[k]));
  const checked = bought.filter((k) => { const slot = build[k]; return slot && "id" in slot && mine[slot.id]; }).length;
  const by = (status: Result["status"]) => results.filter((r) => r.status === status);
  const failed = by("fail");
  const bad = new Set(failed.filter((r) => r.id !== "budget").flatMap((r) => r.kinds));

  /** What would break if this part went in, so that the list says it before the choice. */
  const clash = (kind: Kind, id: string) => {
    const before = new Set(failed.map((r) => r.id));
    return checkBuild(catalog, { ...build, [kind]: { id, owned: false } }, needs, minimums).find((r) => r.status === "fail" && !before.has(r.id));
  };
  const swap = (kind: Kind, id: string) => {
    const { [kind]: _, ...rest } = build;
    onChange({ ...shown, build: id ? { ...rest, [kind]: { id, owned: false } } : rest, pins: [...new Set([...pins, kind])] });
  };
  const undo = (kind: Kind) => {
    const { [kind]: _, ...rest } = build;
    onChange({ ...shown, build: base[kind] ? { ...rest, [kind]: base[kind] } : rest, pins: pins.filter((k) => k !== kind) });
  };
  const send = async () => {
    if (await onRevise(request.trim())) setRequest("");
  };
  const copy = async () => {
    const lines = KINDS.flatMap((k) => (build[k] && !isOwned(build[k]) ? [`${KIND_NAMES[k]}: ${partOf(catalog, k, build[k])?.name}, ${zl(partOf(catalog, k, build[k])?.price ?? 0)}`] : []));
    await navigator.clipboard.writeText([...lines, total === null ? "" : `Razem: ${zl(total)}`].join("\n")).then(() => setCopied("Skopiowano"), () => setCopied("Nie udało się skopiować"));
  };
  const rule = (r: Result) => <li key={r.id} className={r.status} data-testid={`rule-${r.id}`}><strong>{r.title}</strong><p>{r.detail}</p></li>;

  return (
    <article className="build" aria-busy={working} data-testid="build">
      <header>
        <h2>{shown.name}</h2>
        <p className="total"><strong>{total === null ? "brak ceny" : zl(total)}</strong>{needs.budget !== null && total !== null && <small className={total > needs.budget ? "over" : ""}>{total > needs.budget ? `${zl(total - needs.budget)} ponad budżet` : `zostaje ${zl(needs.budget - total)}`}</small>}</p>
      </header>
      <p className={failed.length ? "verdict bad" : "verdict"}>{failed.length ? `Złamane reguły: ${failed.length}` : by("verify").length ? `Nic się nie wyklucza. Do sprawdzenia: ${by("verify").length}` : "Części pasują do siebie według sprawdzonych reguł"}</p>
      <p><small data-testid="price-count">Ceny wpisane przez Ciebie: {checked} z {bought.length}.{checked < bought.length ? " Reszta to ceny z bazy." : ""}</small></p>
      <p>{shown.summary}</p>
      <ul className="slots">{KINDS.map((kind) => {
        const slot = build[kind];
        const own = slot && isOwned(slot);
        const part = partOf(catalog, kind, slot);
        const optional = kind === "gpu" || kind === "cooler";
        return (
          <li key={kind} className={bad.has(kind) ? "bad" : ""} data-testid={`slot-${kind}`}>
            <div className="line"><span className="kind">{KIND_NAMES[kind]}</span><span className="price">{own ? "już masz" : part?.price ? zl(part.price) : ""}</span></div>
            {own ? <strong>{part?.name}</strong> : (
              <select aria-label={`${KIND_NAMES[kind]}, ${shown.name}`} value={slot && "id" in slot ? slot.id : ""} disabled={busy} onChange={(e) => swap(kind, e.target.value)}>
                {(optional || !slot) && <option value="">{kind === "gpu" ? "bez osobnej karty" : kind === "cooler" ? "z zestawu procesora" : "brak"}</option>}
                {catalog.filter((p) => p.kind === kind).map((p) => {
                  const why = slot && "id" in slot && p.id === slot.id ? undefined : clash(kind, p.id);
                  return <option key={p.id} value={p.id}>{p.name}, {p.price ? zl(p.price) : "brak ceny"}{why ? ` ✕ ${why.title.toLowerCase()}` : ""}</option>;
                })}
              </select>
            )}
            {pins.includes(kind) ? <small className="mine">Twój wybór. <button type="button" className="link" disabled={busy} aria-label={`Cofnij: ${KIND_NAMES[kind]}`} onClick={() => undo(kind)}>{same(slot, base[kind]) ? "Pozwól agentowi zmienić" : "Cofnij"}</button></small> : shown.reasons[kind] && !own && <small>{shown.reasons[kind]}</small>}
            {!own && part && <PriceSource key={part.id} part={part} mine={mine[part.id]} where={shown.name} sample={sample} onPrice={onPrice} />}
          </li>
        );
      })}</ul>
      <div className="change">
        <label htmlFor={`request-${shown.name}`}>Co zmienić
          <textarea id={`request-${shown.name}`} rows={2} maxLength={600} value={request} placeholder="np. większy dysk kosztem karty" onChange={(e) => setRequest(e.target.value)} /></label>
        <div className="row">
          <button type="button" className="primary" disabled={busy || !ready || (!pins.length && request.trim().length < 3)} onClick={() => void send()}>{working ? "Agent pracuje…" : pins.length ? "Dopasuj resztę do moich zmian" : "Zmień zestaw"}</button>
          <button type="button" onClick={() => void copy()}>Kopiuj listę zakupów</button><span role="status">{copied}</span>
        </div>
      </div>
      {failed.length > 0 && <><h3>Złamane reguły</h3><ul className="rules">{failed.map(rule)}</ul></>}
      {by("verify").length > 0 && <><h3>Do sprawdzenia</h3><ul className="rules">{by("verify").map(rule)}</ul></>}
      <details><summary>Spełnione ({by("pass").length})</summary><ul className="rules">{by("pass").map(rule)}</ul></details>
      <details><summary>Czego aplikacja nie sprawdza</summary><ul>{NOT_CHECKED.map((t) => <li key={t}>{t}</li>)}</ul></details>
    </article>
  );
}
