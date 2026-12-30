"use client";

import { LanguageSwitch, useLanguage, useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import { type FindingList, type InvoiceList, type MessageList, type Office, SOURCES, STATES, type View } from "../../../shared/types";
import { Ask } from "./Ask";
import type { Open } from "./FindingCard";
import { Findings } from "./Findings";
import { ImportDialog } from "./ImportDialog";
import { InvoiceView, type Point } from "./InvoiceView";
import { List } from "./List";
import { Messages } from "./Messages";
import { MessageView } from "./MessageView";
import { ReportView } from "./ReportView";
import { RestoreButton } from "./RestoreButton";
import { changeAddress, useAddress } from "./useAddress";
import { useAnswer } from "./useAnswer";
import { useHost } from "./useHost";
import { useImports } from "./useImports";
import { formats, sourceName, stateName } from "./words";

const FILTERS = ["company", "month", "state", "source"] as const;
type Filter = (typeof FILTERS)[number];

/** The address holds what is shown, so that a link, "back" and the hub can open the same view. `host` is the hub when the screen stands in its frame. */
export function Workspace({ host }: { host: string | null }) {
  const say = useSay();
  const format = formats(useLanguage());
  const address = useAddress();
  const [said, setSaid] = useState("");
  const [version, setVersion] = useState(0);
  const [point, setPoint] = useState<Point | null>(null);
  /** What the hub or an answer shows must not take the focus from the field in which the person writes. */
  const [asked, setAsked] = useState(false);
  const filter = new URLSearchParams(FILTERS.flatMap((name) => (address.get(name) ? [[name, address.get(name)!]] : [])));
  const part = (...names: Filter[]) => new URLSearchParams([...filter].filter(([name]) => names.includes(name as Filter)));
  const office = useAnswer<Office>("office", version);
  const list = useAnswer<InvoiceList>(`invoices?${filter}`, version);
  const findings = useAnswer<FindingList>(`findings?${part("company", "month")}`, version);
  const messages = useAnswer<MessageList>(`messages?${part("company", "month")}`, version);
  const refresh = () => setVersion((n) => n + 1);
  const imports = useImports(refresh);
  const opened = address.get("invoice");
  const written = address.get("message");
  const companies = office.body?.companies ?? [];

  const [company, month] = [filter.get("company"), filter.get("month")];
  const reported = address.get("report") === "1" && company && month ? `reports?${part("company", "month")}` : null;

  const go = (changes: Partial<Record<Filter | "invoice" | "report" | "message" | "import", string>>, how: "pushState" | "replaceState") => {
    const next = new URLSearchParams(location.search);
    for (const [name, value] of Object.entries(changes)) value ? next.set(name, value) : next.delete(name);
    changeAddress(next, how);
  };
  const open: Open = (invoice, kind) => {
    setSaid("");
    setAsked(false);
    setPoint(kind ? { kind } : null);
    if (invoice !== opened) go({ invoice }, "pushState");
  };
  const changed = (text = "") => { setSaid(text); refresh(); };
  const show = (view: View, how: "pushState" | "replaceState", report = false) => {
    setSaid("");
    setAsked(true);
    setPoint(null);
    go({ company: "", month: "", state: "", source: "", invoice: "", message: "", import: "", ...view, report: report ? "1" : "" }, how);
  };
  const keep = useHost(host, { onAnswer: refresh, onView: (view) => show(view, "replaceState") });
  const clear = () => go({ company: "", month: "", state: "", source: "", invoice: "", report: "", message: "" }, "replaceState");

  // A report of a guest that went to an account with an Office of its own names a Company that is not there.
  const gone = !!office.body && !!company && !companies.some(({ id }) => id === company);
  useEffect(() => { if (gone) go({ company: "", invoice: "", report: "", message: "" }, "replaceState"); }, [gone]);

  const last = useRef(opened);
  useEffect(() => {
    if (last.current && !opened && !asked) document.getElementById(`invoice-${last.current}`)?.focus();
    last.current = opened;
  }, [opened]);

  const choices: Record<Filter, { label: string; all: string; options: [string, string][] }> = {
    company: { label: say("Firma", "Company"), all: say("Wszystkie", "All"), options: companies.map(({ id, name }) => [id, name]) },
    month: { label: say("Miesiąc", "Month"), all: say("Wszystkie", "All"), options: (office.body?.months ?? []).map((month) => [month, format.month(month)]) },
    state: { label: say("Stan", "State"), all: say("Każdy", "Any"), options: STATES.map((state) => [state, stateName(say)[state]]) },
    source: { label: say("Źródło", "Source"), all: say("Każde", "Any"), options: SOURCES.map((source) => [source, sourceName(say)[source]]) },
  };
  const problem = office.error ?? list.error ?? findings.error;

  return (
    <div className={opened ? "workspace open" : "workspace"}>
      <header className="top">
        <h1>{say("Asystent faktur", "Invoice assistant")}</h1>
        <span className="demo">{say("Dane są zmyślone", "All data is made up")}</span>
        <div className="tools">
          <ImportDialog {...imports} companies={companies} asked={address.get("import")} onOpen={open} onJoined={(text, invoice) => { if (invoice) open(invoice); changed(text); }} onClosed={() => address.has("import") && go({ import: "" }, "replaceState")} />
          <RestoreButton onRestored={() => { clear(); imports.again(); changed(say("Dane przykładowe są znowu takie jak na początku.", "The demo data is again as it was at the start.")); }} />
        </div>
        {!host && <LanguageSwitch className="seg" />}
      </header>
      <form className="filters" onSubmit={(event) => event.preventDefault()}>
        {FILTERS.map((name) => (
          <label key={name}>
            {choices[name].label}
            <select value={filter.get(name) ?? ""} onChange={({ target }) => { setSaid(""); go({ [name]: target.value, invoice: "", message: "", ...((name === "state" || name === "source") && { report: "" }) }, "replaceState"); }}>
              <option value="">{choices[name].all}</option>
              {choices[name].options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
        ))}
        <button type="button" aria-pressed={!!reported && !written} disabled={!company || !month} title={company && month ? undefined : say("Wybierz firmę i miesiąc", "Choose a company and a month")} onClick={() => { setSaid(""); go({ report: reported && !written ? "" : "1", invoice: "", message: "" }, "pushState"); }}>{say("Raport miesiąca", "Month report")}</button>
        {filter.size > 0 && <button type="button" onClick={clear}>{say("Wyczyść filtry", "Clear filters")}</button>}
      </form>
      <p role="status" className="status">{said}</p>
      {problem && (
        <p role="alert" className="problem">{problem} <button type="button" onClick={refresh}>{say("Spróbuj ponownie", "Try again")}</button></p>
      )}
      <main className="columns">
        {written ? <MessageView key={written} id={written} version={version} quiet={asked} onOpen={open} onChanged={changed} onKeep={keep} onClose={() => { setAsked(false); go({ message: "", invoice: "" }, "pushState"); }} />
        : reported ? <ReportView path={reported} version={version} quiet={asked} onOpen={open} onKeep={keep} onClose={() => { setAsked(false); go({ report: "", invoice: "" }, "pushState"); }} /> : list.body ? (
          <List {...list.body} companies={companies} loading={list.waiting} opened={opened} csv={`/api/invoices/csv?${part("company", "month", "source")}`} onOpen={open} onDecided={changed}>
            {findings.body && <Findings {...findings.body} companies={companies} onOpen={open} onChanged={changed} />}
            {messages.body && <Messages {...messages.body} companies={companies} onOpen={(message) => { setSaid(""); setAsked(false); go({ message, invoice: "" }, "pushState"); }} />}
          </List>
        ) : !problem && <p className="quiet pane">{say("Wczytuję faktury…", "Loading the invoices…")}</p>}
        {opened && <InvoiceView key={opened} id={opened} companies={companies} version={version} point={point} onOpen={open} onChanged={changed} quiet={asked} from={written ? "message" : reported ? "report" : "list"} onClose={() => { setAsked(false); go({ invoice: "" }, "pushState"); }} />}
      </main>
      {!host && <Ask onOpen={open} onView={(view, report) => show(view, "pushState", report)} />}
    </div>
  );
}
