"use client";

import { useEffect, useState } from "react";
import type { Step } from "@/lib/flow/trace";
import type { AppState } from "@/lib/server/service";
import { api } from "./api";
import { Architecture } from "./Architecture";
import { QualityView } from "./QualityView";
import { browser, type MyPrice, openStorage, tab } from "./storage";
import { Workspace } from "./Workspace";

const VIEWS = [["kreator", "Kreator"], ["architektura", "Architektura"], ["jakosc", "Jakość"]] as const;
type View = (typeof VIEWS)[number][0];
export type Traces = Partial<Record<"needs" | "builds" | "revise", Step[]>>;

const today = () => new Date().toLocaleDateString("sv-SE");

export function Shell() {
  const [app, setApp] = useState<AppState | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("kreator");
  const [traces, setTraces] = useState<Traces>({});
  const [mine, setMine] = useState<Record<string, MyPrice>>({});

  useEffect(() => {
    const follow = () => setView(VIEWS.find(([id]) => id === location.hash.slice(1))?.[0] ?? "kreator");
    follow();
    addEventListener("hashchange", follow);
    api.state().then((state) => {
      openStorage(state.account.id);
      setTraces(tab.traces<Traces>({}));
      setMine(browser.prices());
      setApp(state);
    }).catch((e: Error) => setError(e.message));
    return () => removeEventListener("hashchange", follow);
  }, []);

  const trace = (name: keyof Traces, steps: Step[]) => setTraces((old) => {
    const next = { ...(name === "needs" ? {} : old), [name]: steps };
    tab.saveTraces(next);
    return next;
  });
  const setPrice = (id: string, price: number | null) => setMine((old) => {
    const { [id]: _, ...rest } = old;
    const next = price === null ? rest : { ...rest, [id]: { price, on: today() } };
    browser.savePrices(next);
    return next;
  });
  const clear = () => {
    tab.clear();
    setTraces({});
  };

  if (!app) return <main className="loading">{error ? <p className="error" role="alert">{error}</p> : <p>Wczytuję katalog…</p>}</main>;
  return (
    <>
      <header className="top">
        <h1>Złóż komputer</h1>
        <nav aria-label="Widoki">{VIEWS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined}>{label}</a>)}</nav>
        <span className={app.model.ready && !app.model.fake ? "model" : "model off"}>{app.model.fake ? "Bez modelu: odpowiedzi testowe" : app.model.ready ? app.model.name : "Model niedostępny"}</span>
        <a href={app.account.url}>{app.account.name}</a>
      </header>
      <main>
        <div hidden={view !== "kreator"}><Workspace app={app} mine={mine} onPrice={setPrice} onTrace={trace} onClear={clear} /></div>
        {view === "architektura" && <Architecture app={app} traces={traces} />}
        {view === "jakosc" && <QualityView quality={app.quality} />}
      </main>
    </>
  );
}
