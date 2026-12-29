"use client";

import { useEffect, useMemo, useState } from "react";
import type { Proposal, Shortage } from "@/lib/agent/build";
import { partOf, withMyPrices } from "@/lib/catalog";
import type { Step } from "@/lib/flow/trace";
import { zl } from "@/lib/rules";
import type { AppState } from "@/lib/server/service";
import { type Build, type Fixed, KIND_NAMES, KINDS, type Needs } from "@/lib/types";
import { api } from "./api";
import { BuildCard, type Shown } from "./BuildCard";
import { NeedsForm } from "./NeedsForm";
import { type MyPrice, tab } from "./storage";

interface Saved {
  text: string;
  needs: Needs | null;
  owned: Build;
  question: string | null;
  builds: Shown[];
}
const EMPTY: Saved = { text: "", needs: null, owned: {}, question: null, builds: [] };
const EXAMPLES = ["Komputer do gier w 1440p, do 12000 zł, cichy.", "Montaż wideo 4K, budżet 15000 zł, przyda się Wi-Fi.", "Do nauki i internetu, do 5000 zł, mała obudowa."];

const day = (iso: string) => iso.split("-").reverse().slice(0, 2).join(".");
const num = (v: number) => v.toLocaleString("pl-PL", { maximumFractionDigits: 4 });
const show = (p: Proposal): Shown => ({ ...p, base: p.build, pins: [] });

interface Props {
  app: AppState;
  mine: Record<string, MyPrice>;
  onPrice: (id: string, price: number | null) => void;
  onTrace: (name: "needs" | "builds" | "revise", steps: Step[]) => void;
  onClear: () => void;
}

export function Workspace({ app, mine, onPrice, onTrace, onClear }: Props) {
  const [saved, setSaved] = useState<Saved>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [short, setShort] = useState<Shortage | null>(null);

  useEffect(() => setSaved(tab.work(EMPTY)), []);

  const update = (change: Partial<Saved>) =>
    setSaved((old) => {
      const next = { ...old, ...change };
      tab.saveWork(next);
      return next;
    });
  const work = async (name: string, action: () => Promise<void>): Promise<boolean> => {
    setBusy(name);
    setError("");
    setShort(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Coś poszło nie tak.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const { text, needs, owned, question, builds } = saved;
  const { prices } = app;
  const own = useMemo(() => Object.fromEntries(Object.entries(mine).filter(([id]) => app.catalog.some((p) => p.id === id)).map(([id, m]) => [id, m.price])), [mine, app.catalog]);
  const catalog = useMemo(() => withMyPrices(app.catalog, own), [app.catalog, own]);
  const old = Date.now() - Date.parse(prices.to) > 14 * 86_400_000;
  const ready = app.model.ready;
  const minimums = needs && app.skills.find((s) => s.id === needs.use)!.minimums;

  const understand = () => work("needs", async () => {
    const { trace, ...read } = await api.needs(text.trim());
    onTrace("needs", trace);
    update({ ...read, builds: [] });
  });
  const propose = () => work("builds", async () => {
    const result = await api.builds(needs!, owned, own);
    onTrace("builds", result.trace);
    if ("shortage" in result) return setShort(result.shortage);
    update({ builds: result.proposals.map(show) });
    if (result.lost.length) setError(`Nie powstał zestaw: ${result.lost.join(", ")}. Spróbuj ponownie.`);
  });
  const revise = (index: number, request: string) => work(`revise-${index}`, async () => {
    const shown = builds[index]!;
    const fixed: Fixed = { ...owned, ...Object.fromEntries(shown.pins.map((k) => [k, shown.build[k] ?? null])) };
    const result = await api.revise(needs!, fixed, own, shown.build, shown.name, request);
    onTrace("revise", result.trace);
    if ("shortage" in result) return setShort(result.shortage);
    update({ builds: builds.map((b, i) => (i === index ? { ...show(result.proposals[0]!), pins: b.pins } : b)) });
  });
  const clear = () => {
    onClear();
    setSaved(EMPTY);
    setShort(null);
    setError("");
  };

  return (
    <div>
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>Ukryj</button></p>}
      {!ready && <p className="warn">{app.model.message}</p>}
      <section className="ask">
        <h2>1. Do czego ma być komputer?</h2>
        <label htmlFor="text">Napisz zwykłymi słowami: do czego, ile możesz wydać i jakie części już masz.</label>
        <textarea id="text" rows={3} maxLength={2000} value={text} onChange={(e) => update({ text: e.target.value })} />
        <div className="row">
          <button type="button" className={needs ? "" : "primary"} disabled={busy !== null || !ready || text.trim().length < 5} onClick={() => void understand()}>{busy === "needs" ? "Czytam…" : "Odczytaj potrzeby"}</button>
          {(text || needs) && <button type="button" onClick={clear} disabled={busy !== null}>Zacznij od nowa</button>}
          {!text && EXAMPLES.map((e) => <button key={e} type="button" className="link" onClick={() => update({ text: e })}>{e}</button>)}
        </div>
        <p><small>Opis trafia do modelu ({app.model.name || "brak"}). Nie wpisuj danych osobowych. Aplikacja nie zapisuje go na dysku.</small></p>
      </section>
      {needs && minimums && (
        <section className="ask">
          <h2>2. Tak to zrozumiałem</h2>
          {question && <p className="warn">{question} Popraw niżej, jeśli trzeba.</p>}
          <NeedsForm catalog={catalog} needs={needs} owned={owned} disabled={busy !== null} onNeeds={(n) => update({ needs: n })} onOwned={(o) => update({ owned: o, builds: [] })} />
          <button type="button" className="primary" disabled={busy !== null || !ready} onClick={() => void propose()}>{busy === "builds" ? "Dobieram dwa zestawy…" : "Dobierz dwa zestawy"}</button>
          {busy === "builds" && <p role="status"><small>Zwykle trwa to do minuty.</small></p>}
        </section>
      )}
      {short && (
        <section className="ask" data-testid="shortage">
          <h2>Za mały budżet</h2>
          <p>Najtańszy zestaw, który spełnia te wymagania, kosztuje <strong>{zl(short.price)}</strong>. Brakuje <strong>{zl(short.missing)}</strong>.</p>
          <ul>{KINDS.filter((k) => short.build[k]).map((k) => <li key={k}>{KIND_NAMES[k]}: {partOf(catalog, k, short.build[k])?.name}</li>)}</ul>
          <p>Zwiększ budżet, zmniejsz wymagania albo użyj części, które już masz.</p>
        </section>
      )}
      {needs && minimums && builds.length > 0 && (
        <div className="builds">{builds.map((b, i) => (
          <BuildCard key={b.name} catalog={catalog} sample={prices.sample} mine={mine} onPrice={onPrice} shown={b} needs={needs} minimums={minimums} busy={busy !== null} working={busy === `revise-${i}`} ready={ready}
            onChange={(next) => update({ builds: builds.map((x, j) => (j === i ? next : x)) })} onRevise={(request) => revise(i, request)} />
        ))}</div>
      )}
      <footer><small>{prices.sample ? "Ceny są przykładowe i zaokrąglone. Aktualne szacunki pobierze polecenie bun run prices." : `Ceny są szacunkowe: typowe ceny w sklepach w USA z ${day(prices.from)}–${day(prices.to)}, przeliczone po kursie NBP ${num(prices.usdPln)} zł i z polskim VAT.`} Chłodzenia mają ceny z polskich sklepów. Twoje ceny mają pierwszeństwo i zostają tylko w tej przeglądarce.{old ? " Te ceny mają ponad dwa tygodnie." : ""} </small><small>Klasy wydajności od 1 do 5 to ocena, nie pomiar. Przed zakupem porównaj parametry ze stronami producentów.</small></footer>
    </div>
  );
}
