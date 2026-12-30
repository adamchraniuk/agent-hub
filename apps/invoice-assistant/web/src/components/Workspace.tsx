"use client";

import { LanguageSwitch, useLanguage, useSay } from "language/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type InvoiceList, type Office, SOURCES, STATES } from "../../../shared/types";
import { ImportDialog } from "./ImportDialog";
import { InvoiceView } from "./InvoiceView";
import { List } from "./List";
import { RestoreButton } from "./RestoreButton";
import { useAnswer } from "./useAnswer";
import { useImports } from "./useImports";
import { formats, sourceName, stateName } from "./words";

const FILTERS = ["company", "month", "state", "source"] as const;
type Filter = (typeof FILTERS)[number];

/** The address holds what is shown, so that a link, "back" and the hub can open the same view. */
export function Workspace({ framed }: { framed: boolean }) {
  const say = useSay();
  const format = formats(useLanguage());
  const address = useSearchParams();
  const [restored, setRestored] = useState(false);
  const filter = new URLSearchParams(FILTERS.flatMap((name) => (address.get(name) ? [[name, address.get(name)!]] : [])));
  const office = useAnswer<Office>("office");
  const list = useAnswer<InvoiceList>(`invoices?${filter}`);
  const imports = useImports(() => { office.again(); list.again(); });
  const opened = address.get("invoice");
  const companies = office.body?.companies ?? [];

  const go = (changes: Partial<Record<Filter | "invoice", string>>, how: "pushState" | "replaceState") => {
    const next = new URLSearchParams(location.search);
    for (const [name, value] of Object.entries(changes)) value ? next.set(name, value) : next.delete(name);
    window.history[how](null, "", next.size ? `?${next}` : location.pathname);
  };
  const clear = () => go({ company: "", month: "", state: "", source: "", invoice: "" }, "replaceState");

  const last = useRef(opened);
  useEffect(() => {
    if (last.current && !opened) document.getElementById(`invoice-${last.current}`)?.focus();
    last.current = opened;
  }, [opened]);

  const choices: Record<Filter, { label: string; all: string; options: [string, string][] }> = {
    company: { label: say("Firma", "Company"), all: say("Wszystkie", "All"), options: companies.map(({ id, name }) => [id, name]) },
    month: { label: say("Miesiąc", "Month"), all: say("Wszystkie", "All"), options: (office.body?.months ?? []).map((month) => [month, format.month(month)]) },
    state: { label: say("Stan", "State"), all: say("Każdy", "Any"), options: STATES.map((state) => [state, stateName(say)[state]]) },
    source: { label: say("Źródło", "Source"), all: say("Każde", "Any"), options: SOURCES.map((source) => [source, sourceName(say)[source]]) },
  };
  const problem = office.error ?? list.error;

  return (
    <div className={opened ? "workspace open" : "workspace"}>
      <header className="top">
        <h1>{say("Asystent faktur", "Invoice assistant")}</h1>
        <span className="demo">{say("Dane są zmyślone", "All data is made up")}</span>
        <div className="tools">
          <ImportDialog {...imports} companies={companies} onOpen={(invoice) => go({ invoice }, "pushState")} />
          <RestoreButton onRestored={() => { clear(); office.again(); list.again(); imports.again(); setRestored(true); }} />
        </div>
        {!framed && <LanguageSwitch className="seg" />}
      </header>
      <form className="filters" onSubmit={(event) => event.preventDefault()}>
        {FILTERS.map((name) => (
          <label key={name}>
            {choices[name].label}
            <select value={filter.get(name) ?? ""} onChange={({ target }) => { setRestored(false); go({ [name]: target.value, invoice: "" }, "replaceState"); }}>
              <option value="">{choices[name].all}</option>
              {choices[name].options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
        ))}
        {filter.size > 0 && <button type="button" onClick={clear}>{say("Wyczyść filtry", "Clear filters")}</button>}
      </form>
      <p role="status" className="status">{restored && say("Dane przykładowe są znowu takie jak na początku.", "The demo data is again as it was at the start.")}</p>
      {problem && (
        <p role="alert" className="problem">{problem} <button type="button" onClick={() => { office.again(); list.again(); }}>{say("Spróbuj ponownie", "Try again")}</button></p>
      )}
      <main className="columns">
        {list.body ? <List {...list.body} companies={companies} waiting={list.waiting} opened={opened} onOpen={(invoice) => go({ invoice }, "pushState")} /> : !problem && <p className="quiet pane">{say("Wczytuję faktury…", "Loading the invoices…")}</p>}
        {opened && <InvoiceView key={opened} id={opened} companies={companies} onClose={() => go({ invoice: "" }, "pushState")} />}
      </main>
    </div>
  );
}
