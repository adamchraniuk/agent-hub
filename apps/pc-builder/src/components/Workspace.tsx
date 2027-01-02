"use client";

import { localeOf, say, spoken } from "language";
import { type Taken } from "pc-drawing";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Proposal, Shortage } from "@/lib/agent/build";
import { buildName } from "@/lib/buildNames";
import { partOf, withMyPrices } from "@/lib/catalog";
import { day } from "@/lib/day";
import type { Step } from "@/lib/flow/trace";
import { zl } from "@/lib/rules";
import type { AppState } from "@/lib/server/service";
import { languageOfText } from "@/lib/textLanguage";
import { type Build, type Fixed, type Kind, kindName, KINDS, type Needs } from "@/lib/types";
import { api } from "./api";
import { type Basis, same, type Shown } from "./build";
import { BuildEditor } from "./BuildEditor";
import { BuildDrawing } from "./BuildDrawing";
import { Compare } from "./Compare";
import { NeedsForm } from "./NeedsForm";
import { NeedsLine } from "./NeedsLine";
import { type MyPrice, tab } from "./storage";

interface Saved {
  text: string;
  needs: Needs | null;
  owned: Build;
  question: string | null;
  builds: Shown[];
  view: "compare" | "edit";
  /** The build whose parts are shown. */
  at: number;
}
const EMPTY: Saved = { text: "", needs: null, owned: {}, question: null, builds: [], view: "compare", at: 0 };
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

  /** What was there before a budget was taken. This app keeps no versions, so one step back is here. */
  const [before, setBefore] = useState<{ builds: Shown[]; needs: Needs; budget: number } | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  const description = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const [arrived, setArrived] = useState(0);

  useEffect(() => setSaved(tab.work(EMPTY)), []);
  useEffect(() => { if (arrived) heading.current?.focus(); }, [arrived]);
  useEffect(() => { if (error || short) message.current?.scrollIntoView({ block: "nearest" }); }, [error, short]);

  const update = (change: Partial<Saved>) => {
    if (change.builds || change.needs) setBefore(null);
    setSaved((old) => {
      const next = { ...old, ...change };
      tab.saveWork(next);
      return next;
    });
  };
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

  const { text, needs, owned, question, builds, view } = saved;
  const at = Math.min(saved.at, builds.length - 1);
  const comparing = view === "compare" && builds.length > 1;
  const { prices } = app;
  const own = useMemo(() => Object.fromEntries(Object.entries(mine).filter(([id]) => app.catalog.some((p) => p.id === id)).map(([id, m]) => [id, m.price])), [mine, app.catalog]);
  const catalog = useMemo(() => withMyPrices(app.catalog, own), [app.catalog, own]);
  const old = Date.now() - Date.parse(prices.to) > 14 * 86_400_000;
  const ready = app.model.ready;
  const minimums = needs && app.skills.find((s) => s.id === needs.use)!.minimums;
  const basis = useMemo((): Basis | null => needs && minimums && { catalog, sample: prices.sample, mine, needs, minimums }, [catalog, prices.sample, mine, needs, minimums]);

  const understand = () => work("needs", async () => {
    const { trace, ...read } = await api.needs(text.trim());
    onTrace("needs", trace);
    update({ ...read, builds: [] });
  });
  const propose = () => work("builds", async () => {
    const result = await api.builds(needs!, owned, own, languageOfText(text));
    onTrace("builds", result.trace);
    if ("shortage" in result) return setShort(result.shortage);
    update({ builds: result.proposals.map(show), view: "compare", at: 0 });
    setUnfolded(false);
    setArrived((n) => n + 1);
    if (result.lost.length) setError(say(`Nie powstał zestaw: ${result.lost.map(buildName).join(", ")}. Spróbuj ponownie.`, `This build was not made: ${result.lost.map(buildName).join(", ")}. Try again.`));
  });
  const fixedIn = ({ pins, build }: Shown): Fixed => ({ ...owned, ...Object.fromEntries(pins.map((k) => [k, build[k] ?? null])) });
  const take = (index: number, { budget }: Taken, build: Build) => {
    const was = builds[index]!;
    const reasons = Object.fromEntries(Object.entries(was.reasons).filter(([kind]) => same(was.build[kind as Kind], build[kind as Kind])));
    update({ needs: { ...needs!, budget }, builds: builds.map((b, i) => (i === index ? { ...b, build, base: build, reasons, summary: "" } : b)) });
    setBefore({ builds, needs: needs!, budget });
  };
  const revise = (index: number, request: string) => work(`revise-${index}`, async () => {
    const shown = builds[index]!;
    const fixed = fixedIn(shown);
    const result = await api.revise(needs!, fixed, own, shown.build, shown.name, request, languageOfText(request) ?? languageOfText(text));
    onTrace("revise", result.trace);
    if ("shortage" in result) return setShort(result.shortage);
    update({ builds: builds.map((b, i) => (i === index ? { ...show(result.proposals[0]!), pins: b.pins } : b)) });
  });
  const clear = () => {
    if ((needs || builds.length) && !confirm(say("Usunąć opis, potrzeby i zestawy? Nie da się tego cofnąć. Twoje ceny zostaną.", "Delete the description, the needs and the builds? This cannot be undone. Your prices stay."))) return;
    onClear();
    setSaved(EMPTY);
    setShort(null);
    setError("");
    setUnfolded(false);
    requestAnimationFrame(() => description.current?.focus());
  };

  return (
    <div className="work">
      <h2 className="vh" ref={heading} tabIndex={-1}>{builds.length > 0 ? say("Zestawy", "Builds") : say("Potrzeby", "Needs")}</h2>
      {!ready && <p className="issue">{app.model.message}</p>}
      {builds.length > 0 && needs && <NeedsLine needs={needs} owned={owned} open={unfolded} busy={busy !== null} onOpen={() => setUnfolded(!unfolded)} onClear={clear} />}
      <div className="asks" hidden={builds.length > 0 && !unfolded}>
        <section className="ask">
          <h2>{say("1. Do czego ma być komputer?", "1. What is the computer for?")}</h2>
          <label className="f" htmlFor="text">{say("Napisz zwykłymi słowami: do czego, ile możesz wydać i jakie części już masz.", "Write in your own words: what it is for, how much you can spend and which parts you already have.")}</label>
          <textarea id="text" ref={description} rows={3} maxLength={2000} value={text} onChange={(e) => update({ text: e.target.value })} />
          <div className="row">
            <button type="button" className={needs ? "" : "main"} disabled={busy !== null || !ready || text.trim().length < 5} onClick={() => void understand()}>{busy === "needs" ? say("Czytam…", "Reading…") : say("Odczytaj potrzeby", "Read my needs")}</button>
            {(text || needs) && !builds.length && <button type="button" onClick={clear} disabled={busy !== null}>{say("Zacznij od nowa", "Start again")}</button>}
          </div>
          {!text && <ul className="examples">{examples().map((e) => <li key={e}><button type="button" className="txt" onClick={() => update({ text: e })}>{e}</button></li>)}</ul>}
          <p className="q">{say(`Opis trafia do modelu (${app.model.name || "brak"}). Nie wpisuj danych osobowych. Aplikacja nie zapisuje go na dysku.`, `The description goes to the model (${app.model.name || "none"}). Do not write personal data in it. The app does not save it on disk.`)}</p>
        </section>
        {needs && minimums && (
          <section className="ask">
            <h2>{say("2. Tak to zrozumiałem", "2. This is how I understood it")}</h2>
            {question && <p className="issue">{question} {say("Popraw niżej, jeśli trzeba.", "Correct it below if needed.")}</p>}
            <NeedsForm catalog={catalog} needs={needs} owned={owned} disabled={busy !== null} onNeeds={(n) => update({ needs: n })} onOwned={(o) => update({ owned: o, builds: [] })} />
            <div className="row"><button type="button" className="main" disabled={busy !== null || !ready} onClick={() => void propose()}>{busy === "builds" ? say("Dobieram dwa zestawy…", "Choosing two builds…") : say("Dobierz dwa zestawy", "Choose two builds")}</button>
              {busy === "builds" && <p role="status" className="q">{say("Zwykle trwa to do minuty.", "This usually takes up to a minute.")}</p>}</div>
          </section>
        )}
      </div>
      <div ref={message} className="messages">
        {error && <p className="issue bad" role="alert"><span>{error}</span> <button type="button" onClick={() => setError("")}>{say("Ukryj", "Hide")}</button></p>}
        {short && (
          <section className="issue" data-testid="shortage">
            <h2>{say("Za mały budżet", "The budget is too small")}</h2>
            <p>{say("Najtańszy zestaw, który spełnia te wymagania, kosztuje", "The cheapest build that meets these requirements costs")} <strong>{zl(short.price)}</strong>. {say("Brakuje", "Missing:")} <strong>{zl(short.missing)}</strong>.</p>
            <ul className="dots">{KINDS.filter((k) => short.build[k]).map((k) => <li key={k}>{kindName(k)}: {partOf(catalog, k, short.build[k])?.name}</li>)}</ul>
            <p>{say("Zwiększ budżet, zmniejsz wymagania albo użyj części, które już masz.", "Raise the budget, lower the requirements or use parts that you already have.")}</p>
          </section>
        )}
      </div>
      {basis && builds.length > 0 && (
        <div className="result">
          <div className="switches">
            {builds.length > 1 && <span className="seg" role="group" aria-label={say("Widok zestawów", "View of the builds")}>
              <button type="button" aria-pressed={comparing} onClick={() => update({ view: "compare" })}>{say("Porównaj", "Compare")}</button>
              <button type="button" aria-pressed={!comparing} onClick={() => update({ view: "edit" })}>{say("Zmień części", "Change parts")}</button>
            </span>}
            {!comparing && (builds.length > 1
              ? <span className="seg which" role="group" aria-label={say("Zestaw", "Build")}>{builds.map((b, i) => <button type="button" key={b.name} aria-pressed={i === at} onClick={() => update({ at: i })}>{buildName(b.name)}</button>)}</span>
              : <h3>{buildName(builds[0]!.name)}</h3>)}
          </div>
          {before && <p className="issue" role="status"><span>{before.needs.budget === before.budget ? say("Wzięty lepszy zestaw w tym samym budżecie.", "The better build taken, for the same budget.") : say(`Wzięty budżet: ${zl(before.budget)}.`, `The budget taken: ${zl(before.budget)}.`)}</span> <button type="button" onClick={() => update({ builds: before.builds, needs: before.needs })}>{say("Cofnij", "Undo")}</button></p>}
          {comparing && <Compare basis={basis} builds={builds} working={(i) => busy === `revise-${i}`} onEdit={(i) => { update({ view: "edit", at: i }); setArrived((n) => n + 1); }} />}
          {builds.map((b, i) => (
            <div key={b.name} hidden={comparing || i !== at}>
              <BuildDrawing basis={basis} shown={b} fixed={fixedIn(b)} prices={own} visible={!comparing && i === at} busy={busy !== null} onTake={(taken, build) => take(i, taken, build)}>
                <BuildEditor basis={basis} onPrice={onPrice} shown={b} busy={busy !== null} working={busy === `revise-${i}`} ready={ready}
                  onChange={(next) => update({ builds: builds.map((x, j) => (j === i ? next : x)) })} onRevise={(request) => revise(i, request)} />
              </BuildDrawing>
            </div>
          ))}
        </div>
      )}
      <footer className="q"><p>{prices.sample ? say("Ceny są przykładowe i zaokrąglone. Aktualne szacunki pobierze polecenie bun run prices.", "The prices are samples and rounded. The command bun run prices gets the latest estimates.") : say(`Ceny są szacunkowe: typowe ceny w sklepach w USA z ${day(prices.from, false)}–${day(prices.to, false)}, przeliczone po kursie NBP ${num(prices.usdPln)} zł i z polskim VAT.`, `The prices are estimates: typical prices in US shops from ${day(prices.from, false)}–${day(prices.to, false)}, converted at the rate of the Polish central bank, ${num(prices.usdPln)} zł, with Polish VAT.`)} {say("Chłodzenia mają ceny z polskich sklepów. Twoje ceny mają pierwszeństwo i zostają tylko w tej przeglądarce.", "Coolers have prices from Polish shops. Your own prices come first and stay only in this browser.")}{old ? say(" Te ceny mają ponad dwa tygodnie.", " These prices are more than two weeks old.") : ""} </p><p>{say("Klasy wydajności od 1 do 5 to ocena, nie pomiar. Przed zakupem porównaj parametry ze stronami producentów.", "The performance grades from 1 to 5 are a judgement, not a measurement. Before you buy, compare the specifications with the makers' pages.")}</p></footer>
    </div>
  );
}
