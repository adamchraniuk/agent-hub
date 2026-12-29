"use client";

import { localeOf, say, spoken } from "language";
import { useEffect, useMemo, useState } from "react";
import type { Proposal, Shortage } from "@/lib/agent/build";
import { buildName } from "@/lib/buildNames";
import { partOf, withMyPrices } from "@/lib/catalog";
import { day } from "@/lib/day";
import type { Step } from "@/lib/flow/trace";
import { zl } from "@/lib/rules";
import type { AppState } from "@/lib/server/service";
import { languageOfText } from "@/lib/textLanguage";
import { type Build, type Fixed, kindName, KINDS, type Needs } from "@/lib/types";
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
const examples = () => [say("Komputer do gier w 1440p, do 12000 zł, cichy.", "A quiet computer for games in 1440p, up to 12000 zł."), say("Montaż wideo 4K, budżet 15000 zł, przyda się Wi-Fi.", "Editing 4K video, budget 15000 zł, Wi-Fi would help."), say("Do nauki i internetu, do 5000 zł, mała obudowa.", "For school and the internet, up to 5000 zł, a small case.")];

const num = (v: number) => v.toLocaleString(localeOf(spoken()), { maximumFractionDigits: 4 });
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
      setError(e instanceof Error ? e.message : say("Coś poszło nie tak.", "Something went wrong."));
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
    const result = await api.builds(needs!, owned, own, languageOfText(text));
    onTrace("builds", result.trace);
    if ("shortage" in result) return setShort(result.shortage);
    update({ builds: result.proposals.map(show) });
    if (result.lost.length) setError(say(`Nie powstał zestaw: ${result.lost.map(buildName).join(", ")}. Spróbuj ponownie.`, `This build was not made: ${result.lost.map(buildName).join(", ")}. Try again.`));
  });
  const revise = (index: number, request: string) => work(`revise-${index}`, async () => {
    const shown = builds[index]!;
    const fixed: Fixed = { ...owned, ...Object.fromEntries(shown.pins.map((k) => [k, shown.build[k] ?? null])) };
    const result = await api.revise(needs!, fixed, own, shown.build, shown.name, request, languageOfText(request) ?? languageOfText(text));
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
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>{say("Ukryj", "Hide")}</button></p>}
      {!ready && <p className="warn">{app.model.message}</p>}
      <section className="ask">
        <h2>{say("1. Do czego ma być komputer?", "1. What is the computer for?")}</h2>
        <label htmlFor="text">{say("Napisz zwykłymi słowami: do czego, ile możesz wydać i jakie części już masz.", "Write in your own words: what it is for, how much you can spend and which parts you already have.")}</label>
        <textarea id="text" rows={3} maxLength={2000} value={text} onChange={(e) => update({ text: e.target.value })} />
        <div className="row">
          <button type="button" className={needs ? "" : "primary"} disabled={busy !== null || !ready || text.trim().length < 5} onClick={() => void understand()}>{busy === "needs" ? say("Czytam…", "Reading…") : say("Odczytaj potrzeby", "Read my needs")}</button>
          {(text || needs) && <button type="button" onClick={clear} disabled={busy !== null}>{say("Zacznij od nowa", "Start again")}</button>}
          {!text && examples().map((e) => <button key={e} type="button" className="link" onClick={() => update({ text: e })}>{e}</button>)}
        </div>
        <p><small>{say(`Opis trafia do modelu (${app.model.name || "brak"}). Nie wpisuj danych osobowych. Aplikacja nie zapisuje go na dysku.`, `The description goes to the model (${app.model.name || "none"}). Do not write personal data in it. The app does not save it on disk.`)}</small></p>
      </section>
      {needs && minimums && (
        <section className="ask">
          <h2>{say("2. Tak to zrozumiałem", "2. This is how I understood it")}</h2>
          {question && <p className="warn">{question} {say("Popraw niżej, jeśli trzeba.", "Correct it below if needed.")}</p>}
          <NeedsForm catalog={catalog} needs={needs} owned={owned} disabled={busy !== null} onNeeds={(n) => update({ needs: n })} onOwned={(o) => update({ owned: o, builds: [] })} />
          <button type="button" className="primary" disabled={busy !== null || !ready} onClick={() => void propose()}>{busy === "builds" ? say("Dobieram dwa zestawy…", "Choosing two builds…") : say("Dobierz dwa zestawy", "Choose two builds")}</button>
          {busy === "builds" && <p role="status"><small>{say("Zwykle trwa to do minuty.", "This usually takes up to a minute.")}</small></p>}
        </section>
      )}
      {short && (
        <section className="ask" data-testid="shortage">
          <h2>{say("Za mały budżet", "The budget is too small")}</h2>
          <p>{say("Najtańszy zestaw, który spełnia te wymagania, kosztuje", "The cheapest build that meets these requirements costs")} <strong>{zl(short.price)}</strong>. {say("Brakuje", "Missing:")} <strong>{zl(short.missing)}</strong>.</p>
          <ul>{KINDS.filter((k) => short.build[k]).map((k) => <li key={k}>{kindName(k)}: {partOf(catalog, k, short.build[k])?.name}</li>)}</ul>
          <p>{say("Zwiększ budżet, zmniejsz wymagania albo użyj części, które już masz.", "Raise the budget, lower the requirements or use parts that you already have.")}</p>
        </section>
      )}
      {needs && minimums && builds.length > 0 && (
        <div className="builds">{builds.map((b, i) => (
          <BuildCard key={b.name} catalog={catalog} sample={prices.sample} mine={mine} onPrice={onPrice} shown={b} needs={needs} minimums={minimums} busy={busy !== null} working={busy === `revise-${i}`} ready={ready}
            onChange={(next) => update({ builds: builds.map((x, j) => (j === i ? next : x)) })} onRevise={(request) => revise(i, request)} />
        ))}</div>
      )}
      <footer><small>{prices.sample ? say("Ceny są przykładowe i zaokrąglone. Aktualne szacunki pobierze polecenie bun run prices.", "The prices are samples and rounded. The command bun run prices gets the latest estimates.") : say(`Ceny są szacunkowe: typowe ceny w sklepach w USA z ${day(prices.from, false)}–${day(prices.to, false)}, przeliczone po kursie NBP ${num(prices.usdPln)} zł i z polskim VAT.`, `The prices are estimates: typical prices in US shops from ${day(prices.from, false)}–${day(prices.to, false)}, converted at the rate of the Polish central bank, ${num(prices.usdPln)} zł, with Polish VAT.`)} {say("Chłodzenia mają ceny z polskich sklepów. Twoje ceny mają pierwszeństwo i zostają tylko w tej przeglądarce.", "Coolers have prices from Polish shops. Your own prices come first and stay only in this browser.")}{old ? say(" Te ceny mają ponad dwa tygodnie.", " These prices are more than two weeks old.") : ""} </small><small>{say("Klasy wydajności od 1 do 5 to ocena, nie pomiar. Przed zakupem porównaj parametry ze stronami producentów.", "The performance grades from 1 to 5 are a judgement, not a measurement. Before you buy, compare the specifications with the makers' pages.")}</small></footer>
    </div>
  );
}
