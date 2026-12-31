"use client";

import { LanguageSwitch, useSay } from "language/react";
import { useEffect, useState } from "react";
import { Menu, ModeSwitch } from "ui/react";
import type { Step } from "@/lib/flow/trace";
import type { AppState } from "@/lib/server/service";
import { api } from "./api";
import { Architecture } from "./Architecture";
import { QualityView } from "./QualityView";
import { browser, type MyPrice, openStorage, tab } from "./storage";
import { Workspace } from "./Workspace";

const VIEWS = [["kreator", { pl: "Kreator", en: "Builder" }], ["architektura", { pl: "Architektura", en: "Architecture" }], ["jakosc", { pl: "Jakość", en: "Quality" }]] as const;
type View = (typeof VIEWS)[number][0];
export type Traces = Partial<Record<"needs" | "builds" | "revise", Step[]>>;

const today = () => new Date().toLocaleDateString("sv-SE");

export function Shell() {
  const say = useSay();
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

  if (!app) return <main className="loading">{error ? <p className="issue bad" role="alert">{error}</p> : <p>{say("Wczytuję katalog…", "Loading the catalogue…")}</p>}</main>;
  const { model, account } = app;
  return (
    <>
      <header className="top">
        <h1>{say("Złóż komputer", "Build a computer")}</h1>
        {(model.fake || !model.ready) && <span className="tag warn">{model.fake ? say("Bez modelu: odpowiedzi testowe", "No model: test answers") : say("Model niedostępny", "Model not available")}</span>}
        <Menu stays label={account.name}>
          <div className="settings">
            <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" /></div>
            <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
            {model.ready && !model.fake && <p><small>Model: {model.name}</small></p>}
            <a href={account.url}>{say("Konto", "Account")}</a>
          </div>
        </Menu>
      </header>
      <nav className="tabs" aria-label={say("Widoki", "Views")}>{VIEWS.map(([id, { pl, en }]) => <a key={id} href={`#${id}`} aria-current={view === id ? "page" : undefined}>{say(pl, en)}</a>)}</nav>
      <main>
        <div hidden={view !== "kreator"}><Workspace app={app} mine={mine} onPrice={setPrice} onTrace={trace} onClear={clear} /></div>
        {view === "architektura" && <Architecture app={app} traces={traces} />}
        {view === "jakosc" && <QualityView quality={app.quality} />}
      </main>
    </>
  );
}
