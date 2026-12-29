import { say } from "language";
import { useMemo, useState } from "react";
import { PriceSource } from "./PriceSource";
import type { MyPrice } from "./storage";
import { buildName } from "@/lib/buildNames";
import { cost, isOwned, partOf } from "@/lib/catalog";
import { checkBuild, notChecked, type Result, zl } from "@/lib/rules";
import type { Minimums } from "@/lib/skills";
import { type Build, type Kind, kindName, KINDS, type Needs, type Part } from "@/lib/types";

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
    const lines = KINDS.flatMap((k) => (build[k] && !isOwned(build[k]) ? [`${kindName(k)}: ${partOf(catalog, k, build[k])?.name}, ${zl(partOf(catalog, k, build[k])?.price ?? 0)}`] : []));
    await navigator.clipboard.writeText([...lines, total === null ? "" : say(`Razem: ${zl(total)}`, `Total: ${zl(total)}`)].join("\n")).then(() => setCopied(say("Skopiowano", "Copied")), () => setCopied(say("Nie udało się skopiować", "Copying failed")));
  };
  const rule = (r: Result) => <li key={r.id} className={r.status} data-testid={`rule-${r.id}`}><strong>{r.title}</strong><p>{r.detail}</p></li>;

  return (
    <article className="build" aria-busy={working} data-testid="build">
      <header>
        <h2>{buildName(shown.name)}</h2>
        <p className="total"><strong>{total === null ? say("brak ceny", "no price") : zl(total)}</strong>{needs.budget !== null && total !== null && <small className={total > needs.budget ? "over" : ""}>{total > needs.budget ? say(`${zl(total - needs.budget)} ponad budżet`, `${zl(total - needs.budget)} over the budget`) : say(`zostaje ${zl(needs.budget - total)}`, `${zl(needs.budget - total)} left`)}</small>}</p>
      </header>
      <p className={failed.length ? "verdict bad" : "verdict"}>{failed.length ? say(`Złamane reguły: ${failed.length}`, `Broken rules: ${failed.length}`) : by("verify").length ? say(`Nic się nie wyklucza. Do sprawdzenia: ${by("verify").length}`, `Nothing clashes. To check: ${by("verify").length}`) : say("Części pasują do siebie według sprawdzonych reguł", "The parts fit together by the rules that were checked")}</p>
      <p><small data-testid="price-count">{say(`Ceny wpisane przez Ciebie: ${checked} z ${bought.length}.`, `Prices you entered: ${checked} of ${bought.length}.`)}{checked < bought.length ? say(" Reszta to ceny z bazy.", " The rest are prices from the data of the app.") : ""}</small></p>
      <p>{shown.summary}</p>
      <ul className="slots">{KINDS.map((kind) => {
        const slot = build[kind];
        const own = slot && isOwned(slot);
        const part = partOf(catalog, kind, slot);
        const optional = kind === "gpu" || kind === "cooler";
        return (
          <li key={kind} className={bad.has(kind) ? "bad" : ""} data-testid={`slot-${kind}`}>
            <div className="line"><span className="kind">{kindName(kind)}</span><span className="price">{own ? say("już masz", "you have it") : part?.price ? zl(part.price) : ""}</span></div>
            {own ? <strong>{part?.name}</strong> : (
              <select aria-label={`${kindName(kind)}, ${buildName(shown.name)}`} value={slot && "id" in slot ? slot.id : ""} disabled={busy} onChange={(e) => swap(kind, e.target.value)}>
                {(optional || !slot) && <option value="">{kind === "gpu" ? say("bez osobnej karty", "no separate card") : kind === "cooler" ? say("z zestawu procesora", "the one that comes with the processor") : say("brak", "none")}</option>}
                {catalog.filter((p) => p.kind === kind).map((p) => {
                  const why = slot && "id" in slot && p.id === slot.id ? undefined : clash(kind, p.id);
                  return <option key={p.id} value={p.id}>{p.name}, {p.price ? zl(p.price) : say("brak ceny", "no price")}{why ? ` ✕ ${why.title.toLowerCase()}` : ""}</option>;
                })}
              </select>
            )}
            {pins.includes(kind) ? <small className="mine">{say("Twój wybór.", "Your choice.")} <button type="button" className="link" disabled={busy} aria-label={say(`Cofnij: ${kindName(kind)}`, `Undo: ${kindName(kind)}`)} onClick={() => undo(kind)}>{same(slot, base[kind]) ? say("Pozwól agentowi zmienić", "Let the agent change it") : say("Cofnij", "Undo")}</button></small> : shown.reasons[kind] && !own && <small>{shown.reasons[kind]}</small>}
            {!own && part && <PriceSource key={part.id} part={part} mine={mine[part.id]} where={buildName(shown.name)} sample={sample} onPrice={onPrice} />}
          </li>
        );
      })}</ul>
      <div className="change">
        <label htmlFor={`request-${shown.name}`}>{say("Co zmienić", "What to change")}
          <textarea id={`request-${shown.name}`} rows={2} maxLength={600} value={request} placeholder={say("np. większy dysk kosztem karty", "e.g. a bigger disk and a cheaper card")} onChange={(e) => setRequest(e.target.value)} /></label>
        <div className="row">
          <button type="button" className="primary" disabled={busy || !ready || (!pins.length && request.trim().length < 3)} onClick={() => void send()}>{working ? say("Agent pracuje…", "The agent is working…") : pins.length ? say("Dopasuj resztę do moich zmian", "Fit the rest to my changes") : say("Zmień zestaw", "Change the build")}</button>
          <button type="button" onClick={() => void copy()}>{say("Kopiuj listę zakupów", "Copy the shopping list")}</button><span role="status">{copied}</span>
        </div>
      </div>
      {failed.length > 0 && <><h3>{say("Złamane reguły", "Broken rules")}</h3><ul className="rules">{failed.map(rule)}</ul></>}
      {by("verify").length > 0 && <><h3>{say("Do sprawdzenia", "To check")}</h3><ul className="rules">{by("verify").map(rule)}</ul></>}
      <details><summary>{say("Spełnione", "Met")} ({by("pass").length})</summary><ul className="rules">{by("pass").map(rule)}</ul></details>
      <details><summary>{say("Czego aplikacja nie sprawdza", "What the app does not check")}</summary><ul>{notChecked().map((t) => <li key={t}>{t}</li>)}</ul></details>
    </article>
  );
}
