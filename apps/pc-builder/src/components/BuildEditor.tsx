import { say } from "language";
import { PARTS } from "pc-drawing";
import { useMemo, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { type Basis, same, type Shown, stateOf } from "./build";
import { PartOptions } from "./PartOptions";
import { PriceSource } from "./PriceSource";
import { buildName } from "@/lib/buildNames";
import { isOwned, partOf } from "@/lib/catalog";
import { notChecked, type Result, zl } from "@/lib/rules";
import { type Kind, kindName, KINDS } from "@/lib/types";

interface Props {
  basis: Basis;
  onPrice: (id: string, price: number | null) => void;
  shown: Shown;
  busy: boolean;
  working: boolean;
  /** Of the balloons on the drawing. */
  numbers: Map<string, number>;
  ready: boolean;
  onChange: (shown: Shown) => void;
  onRevise: (request: string) => Promise<boolean>;
}

const Rule = ({ rule: { id, status, title, detail } }: { rule: Result }) => <li className={status} data-testid={`rule-${id}`}><strong>{title}</strong><p>{detail}</p></li>;

export function BuildEditor({ basis, onPrice, shown, busy, working, numbers, ready, onChange, onRevise }: Props) {
  const { catalog, sample, mine } = basis;
  const [request, setRequest] = useState("");
  const [copied, setCopied] = useState("");
  const [open, setOpen] = useState<Kind | null>(null);
  const aside = useRef<HTMLElement>(null);
  const buttons = useRef<Partial<Record<Kind, HTMLButtonElement | null>>>({});
  useUnsaved(!!request.trim());
  const { build, base, pins } = shown;
  const name = buildName(shown.name);
  const { failed, verify, passed, total, sum, left, over, tone, short } = useMemo(() => stateOf(basis, build), [basis, build]);
  const bought = KINDS.filter((k) => build[k] && !isOwned(build[k]));
  const checked = bought.filter((k) => { const slot = build[k]; return slot && "id" in slot && mine[slot.id]; }).length;
  const bad = new Set(failed.filter((r) => r.id !== "budget").flatMap((r) => r.kinds));

  const swap = (kind: Kind, id: string) => {
    const { [kind]: _, ...rest } = build;
    onChange({ ...shown, build: id ? { ...rest, [kind]: { id, owned: false } } : rest, pins: [...new Set([...pins, kind])] });
    setOpen(null);
    buttons.current[kind]?.focus();
  };
  const undo = (kind: Kind) => {
    const { [kind]: _, ...rest } = build;
    onChange({ ...shown, build: base[kind] ? { ...rest, [kind]: base[kind] } : rest, pins: pins.filter((k) => k !== kind) });
    buttons.current[kind]?.focus();
  };
  const send = async () => {
    setOpen(null);
    if (await onRevise(request.trim())) setRequest("");
  };
  const copy = async () => {
    const lines = KINDS.flatMap((k) => (build[k] && !isOwned(build[k]) ? [`${kindName(k)}: ${partOf(catalog, k, build[k])?.name}, ${zl(partOf(catalog, k, build[k])?.price ?? 0)}`] : []));
    await navigator.clipboard.writeText([...lines, total === null ? "" : say(`Razem: ${zl(total)}`, `Total: ${zl(total)}`)].join("\n")).then(() => setCopied(say("Skopiowano", "Copied")), () => setCopied(say("Nie udało się skopiować", "Copying failed")));
  };

  return (
    <article className="editor" aria-label={name} aria-busy={working} data-testid="editor">
      <div>
        <ul className="slots">{PARTS.map((kind) => {
          const slot = build[kind];
          const own = slot && isOwned(slot);
          const part = partOf(catalog, kind, slot);
          const isOpen = open === kind;
          const without = kind === "gpu" ? say("bez osobnej karty", "no separate card") : kind === "cooler" ? say("z zestawu procesora", "the one that comes with the processor") : say("brak", "none");
          return (
            <li key={kind} className={bad.has(kind) ? "bad" : ""} data-testid={`slot-${kind}`}>
              <div className="part">
                {numbers.has(kind) && <b className="no" aria-label={say(`Numer ${numbers.get(kind)}`, `Number ${numbers.get(kind)}`)}>{numbers.get(kind)}</b>}
                <span className="what"><small>{kindName(kind)}</small><b>{slot ? part?.name ?? say("Tej części nie ma już w katalogu", "This part is not in the catalogue any more") : without}</b></span>
                <span className="price num">{own ? say("już masz", "you have it") : part?.price ? zl(part.price) : slot ? say("brak ceny", "no price") : ""}</span>
                {!own && <button type="button" ref={(node) => { buttons.current[kind] = node; }} disabled={busy} aria-expanded={isOpen} aria-label={`${isOpen ? say("Zwiń", "Close") : say("Zmień", "Change")}: ${kindName(kind)}`} onClick={() => setOpen(isOpen ? null : kind)}>{isOpen ? say("Zwiń", "Close") : say("Zmień", "Change")}</button>}
              </div>
              {pins.includes(kind) ? <p className="mine">{say("Twój wybór.", "Your choice.")} <button type="button" className="txt" disabled={busy} aria-label={`${same(slot, base[kind]) ? say("Pozwól agentowi zmienić", "Let the agent change it") : say("Cofnij", "Undo")}: ${kindName(kind)}`} onClick={() => undo(kind)}>{same(slot, base[kind]) ? say("Pozwól agentowi zmienić", "Let the agent change it") : say("Cofnij", "Undo")}</button></p> : shown.reasons[kind] && !own && <p>{shown.reasons[kind]}</p>}
              {!own && part && <PriceSource key={part.id} part={part} mine={mine[part.id]} where={name} sample={sample} onPrice={onPrice} />}
              {isOpen && !own && <PartOptions basis={basis} build={build} kind={kind} busy={busy} onChoose={(id) => swap(kind, id)} />}
            </li>
          );
        })}</ul>
        <div className="glance"><strong className="num">{sum}</strong><span className={`tag ${tone}`}>{short}</span><button type="button" onClick={() => { aside.current?.scrollIntoView(); aside.current?.focus({ preventScroll: true }); }}>{say("Podsumowanie", "Summary")}</button></div>
      </div>
      <aside ref={aside} tabIndex={-1} aria-label={say("Podsumowanie zestawu", "Summary of the build")}>
        <header>
          <small>{say("Razem, cena szacunkowa", "Total, an estimate")}</small>
          <p className="total"><strong className="num">{sum}</strong>{left && <small className={over ? "over" : ""}>{left}</small>}</p>
          <p className={`verdict ${tone}`}>{failed.length ? short : verify.length ? say(`Nic się nie wyklucza. Do sprawdzenia: ${verify.length}`, `Nothing clashes. To check: ${verify.length}`) : say("Części pasują do siebie według sprawdzonych reguł", "The parts fit together by the rules that were checked")}</p>
        </header>
        <p className="q" data-testid="price-count">{say(`Ceny wpisane przez Ciebie: ${checked} z ${bought.length}.`, `Prices you entered: ${checked} of ${bought.length}.`)}{checked < bought.length ? say(" Reszta to ceny z bazy.", " The rest are prices from the data of the app.") : ""}</p>
        <p>{shown.summary}</p>
        {failed.length > 0 && <section><h3>{say("Złamane reguły", "Broken rules")}</h3><ul className="rules">{failed.map((r) => <Rule key={r.id} rule={r} />)}</ul></section>}
        {verify.length > 0 && <section><h3>{say("Do sprawdzenia", "To check")}</h3><ul className="rules">{verify.map((r) => <Rule key={r.id} rule={r} />)}</ul></section>}
        <details className="more"><summary>{say("Spełnione", "Met")} ({passed.length})</summary><ul className="rules">{passed.map((r) => <Rule key={r.id} rule={r} />)}</ul></details>
        <details className="more"><summary>{say("Czego aplikacja nie sprawdza", "What the app does not check")}</summary><ul className="dots">{notChecked().map((t) => <li key={t}>{t}</li>)}</ul></details>
        <section className="change">
          <label className="f">{say("Co zmienić", "What to change")}
            <textarea rows={2} maxLength={600} value={request} placeholder={say("np. większy dysk kosztem karty", "e.g. a bigger disk and a cheaper card")} onChange={(e) => setRequest(e.target.value)} /></label>
          <button type="button" className="main" disabled={busy || !ready || (!pins.length && request.trim().length < 3)} onClick={() => void send()}>{working ? say("Agent pracuje…", "The agent is working…") : pins.length ? say("Dopasuj resztę do moich zmian", "Fit the rest to my changes") : say("Zmień zestaw", "Change the build")}</button>
        </section>
        <div className="row"><button type="button" onClick={() => void copy()}>{say("Kopiuj listę zakupów", "Copy the shopping list")}</button><span role="status">{copied}</span></div>
      </aside>
    </article>
  );
}
