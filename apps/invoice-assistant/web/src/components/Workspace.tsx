"use client";

import { useLanguage, useSay } from "language/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type FindingList, type InvoiceList, type MessageList, type Office, SOURCES, type StartSums, type View } from "../../../shared/types";
import { Acts, type Open, type Told, useMakeActs } from "./acts";
import { AddView, useSending, waitsForPerson } from "./AddView";
import { Ask } from "./Ask";
import { casesOf } from "../../../shared/cases";
import { type Filters, shownOf } from "./filters";
import { FindingView } from "./FindingView";
import { InvoiceView, type Point } from "./InvoiceView";
import { leave, LeaveDialog } from "./leaving";
import { List } from "./List";
import { Messages } from "./Messages";
import { MessageView } from "./MessageView";
import { QueueView } from "./QueueView";
import { ReportView } from "./ReportView";
import { RestoreDialog } from "./RestoreDialog";
import { Scope, type ScopeProps } from "./Scope";
import { Start } from "./Start";
import { StartView } from "./StartView";
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";
import { changeAddress, leaveHistory, useAddress } from "./useAddress";
import { useAnswer } from "./useAnswer";
import { useHost } from "./useHost";
import { useImports } from "./useImports";
import { useLetters } from "./useLetters";
import { useQueue } from "./useQueue";
import { formats } from "./words";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The hub has a start and calls the list by its name. On a page of its own the screen begins with the list. */
const LIST = "list";
type Tab = "start" | "month" | "queue" | "report" | "messages" | "add";
type Name = "company" | "month" | "state" | "source" | "tab" | "invoice" | "finding" | "report" | "message" | "import";
type Changes = Partial<Record<Name, string>>;
const NOTHING: Changes = { tab: "", invoice: "", finding: "", report: "", message: "", import: "" };

/** An address with an Invoice shows it on the desk, whatever else it names. */
function tabOf(address: URLSearchParams, isApp: boolean): Tab {
  const tab = address.get("tab");
  if (address.get("import") || tab === "add") return "add";
  if (address.get("invoice") || (address.get("finding") && tab !== "queue")) return "month";
  if (address.get("message") || tab === "messages") return "messages";
  if (address.get("report") === "1" || tab === "report") return "report";
  if (tab === "queue") return "queue";
  return isApp && tab !== LIST ? "start" : "month";
}

/** What the hub puts in its own address. */
function placeOf(address: URLSearchParams): Record<string, string> {
  const { embed: _, report: __, tab: ___, ...rest } = Object.fromEntries(address);
  const tab = tabOf(address, true);
  return { ...rest, ...(tab !== "start" && { tab: tab === "month" ? LIST : tab }) };
}
const isSame = (a: Record<string, string>, b: Record<string, string>) => Object.keys({ ...a, ...b }).every((name) => a[name] === b[name]);

/** The address holds what is shown, so that a link, "back" and the hub can open the same view. `host` is the hub when the screen stands in its frame, and with `isApp` the column of the hub has the places of this screen. */
export function Workspace({ host, isApp }: { host: string | null; isApp: boolean }) {
  const say = useSay();
  const format = formats(useLanguage());
  const address = useAddress();
  const [told, setTold] = useState<Told | null>(null);
  const [version, setVersion] = useState(0);
  const [point, setPoint] = useState<Point | null>(null);
  const [sought, setSought] = useState("");
  const [wanted, setWanted] = useState<{ text: string } | null>(null);
  /** The view from which the person opened a message. */
  const [before, setBefore] = useState<{ message: string; label: string; address: string } | null>(null);
  const latestAnswered = useRef<(busy: boolean) => void>(() => {});
  /** The view from which the person opened an Invoice. */
  const [from, setFrom] = useState<{ tab: Tab; address: string } | null>(null);
  /** What the hub or an answer shows must not take the focus from the field in which the person writes. */
  const [asked, setAsked] = useState(true);
  const restoring = useRef<HTMLDialogElement>(null);

  const [company, named] = [address.get("company"), address.get("month")];
  const month = named && MONTH.test(named) ? named : null;
  const tab = tabOf(address, isApp);
  /** What stands in the way of another view. The Company, the month and the filters stay. */
  const CLEAR: Changes = { ...NOTHING, tab: isApp ? LIST : "" };
  /** The start has the matters of every month, and its month is only that of the costs. */
  const scope = new URLSearchParams([...(company ? [["company", company]] : []), ...(month && tab !== "start" ? [["month", month]] : [])]);
  const [invoice, finding, written] = [address.get("invoice"), address.get("finding"), address.get("message")];
  const filters: Filters = { shown: shownOf(address.get("state")), source: SOURCES.find((one) => one === address.get("source")) ?? null, sought };

  const office = useAnswer<Office>("office", version);
  const list = useAnswer<InvoiceList>(`invoices?${scope}`, version);
  const found = useAnswer<FindingList>(`findings?${scope}`, version);
  const sums = useAnswer<StartSums>(tab === "start" ? `start?${new URLSearchParams([...(company ? [["company", company]] : []), ...(month ? [["month", month]] : [])])}` : null, version);
  /** Of all Companies and months, because the person goes on elsewhere while a draft is written. */
  const messages = useAnswer<MessageList>("messages", version);
  const refresh = () => { setVersion((n) => n + 1); hub?.changed(); };
  const imports = useImports(refresh);
  const files = useSending(imports.again);
  const companies = office.body?.companies ?? [];
  const isLoaded = !!list.body && !!found.body && !list.waiting && !found.waiting;
  const listed = useMemo(() => (list.body && found.body ? casesOf(list.body.invoices, found.body.findings) : []), [list.body, found.body]);
  /** Null while the answers may still be about another Company or month. */
  const cases = isLoaded ? listed : null;
  const queue = useQueue(cases, String(scope));
  /** Another Company on the start must not take the field away in which the person has just chosen it. */
  const begun = useRef<typeof cases>(null);
  begun.current = tab === "start" ? cases ?? begun.current : null;

  /** Only the place to begin. It leaves the address, so that coming back to the queue keeps the place of the person. */
  const begin = tab === "queue" && cases ? finding : null;
  useLayoutEffect(() => {
    if (!begin) return;
    queue.begin(begin);
    go({ finding: "" }, "replaceState");
  }, [begin]);

  const go = (changes: Changes, how: "pushState" | "replaceState") => {
    const next = new URLSearchParams(location.search);
    for (const [name, value] of Object.entries(changes)) value ? next.set(name, value) : next.delete(name);
    changeAddress(next, how);
  };
  /** A move that the person asked for. */
  const move = (changes: Changes, how: "pushState" | "replaceState" = "pushState") => leave(() => {
    setAsked(false);
    setPoint(null);
    setTold(null);
    go(changes, how);
  });
  const turn = (to: Tab) => move({ ...CLEAR, ...(to === "report" ? { report: "1" } : to === "month" ? {} : { tab: to === "start" ? "" : to }) });
  const open: Open = (id, kind) => leave(() => {
    setAsked(false);
    setTold(null);
    setPoint(kind ? { kind } : null);
    if (tab !== "month") setFrom({ tab, address: location.search });
    else if (!invoice && !finding) setFrom(null);
    if (id !== invoice) go({ ...CLEAR, invoice: id }, "pushState");
  });
  const show = (view: View, how: "pushState" | "replaceState", report = false) => leave(() => {
    setAsked(true);
    setPoint(null);
    setFrom(null);
    setSought("");
    go({ ...CLEAR, company: "", month: "", state: "", source: "", ...view, report: report ? "1" : "" }, how);
  });
  const hub = useHost(host, isApp, {
    onAnswer: (busy) => latestAnswered.current(busy), onView: (view) => show(view, "replaceState"),
    onPlace: (place) => {
      if (isSame(place, placeOf(new URLSearchParams(location.search)))) return;
      setAsked(true);
      setPoint(null);
      setFrom(null);
      setTold(null);
      changeAddress(new URLSearchParams([["embed", "app"], ...Object.entries(placeOf(new URLSearchParams(place)))]), "replaceState");
    },
  });
  const latestHub = useRef(hub);
  latestHub.current = hub;
  useLayoutEffect(() => (isApp ? leaveHistory((how) => latestHub.current?.place(placeOf(new URLSearchParams(location.search)), how)) : undefined), [isApp]);
  const hasOffice = !!found.body;
  // The first visit opens the Office, and the hub has asked before that what waits in it.
  useEffect(() => { if (isApp && hasOffice) latestHub.current?.changed(); }, [isApp, hasOffice]);
  const acts = useMakeActs({ refresh, tell: setTold, open, isStale: list.stale });

  // A report of a guest that went to an account with an Office of its own names a Company that is not there.
  const gone = !!office.body && !!company && !companies.some(({ id }) => id === company);
  useEffect(() => { if (gone) go({ ...CLEAR, company: "", ...(tab === "start" && { tab: "" }) }, "replaceState"); }, [gone]);

  const opened = invoice ? `invoice-${invoice}` : finding ? `finding-${finding}` : null;
  const last = useRef(opened);
  useEffect(() => {
    if (last.current && !opened && !asked && tab === "month") document.getElementById(last.current)?.focus();
    last.current = opened;
  }, [opened]);

  const backs: Record<Tab, string> = {
    start: say("Wróć do startu", "Back to the start"),
    month: say("Wróć do listy", "Back to the list"), queue: say("Wróć do sprawy", "Back to the matter"), report: say("Wróć do raportu", "Back to the report"),
    messages: say("Wróć do wiadomości", "Back to the message"), add: say("Wróć do dodawania", "Back to adding"),
  };
  const askForLetter = (company: string | null, month: string | null) => {
    const name = companies.find(({ id }) => id === company)?.name;
    const text = [
      say("Napisz wiadomość do firmy", "Write a message to the company"), name && ` ${name}`,
      say(" o tym, co trzeba wyjaśnić", " about what has to be cleared up"), month && say(` za ${format.month(month)}`, ` for ${format.month(month)}`), ".",
    ].filter(Boolean).join("");
    if (hub) hub.ask(text);
    else setWanted({ text });
  };
  const openLetter = (id: string) => {
    const label = invoice ? say("Wróć do faktury", "Back to the invoice") : finding ? say("Wróć do uwagi", "Back to the finding") : backs[tab];
    leave(() => {
      setAsked(false);
      setTold(null);
      setPoint(null);
      setBefore(tab === "messages" ? null : { message: id, label, address: location.search });
      go({ ...CLEAR, message: id }, "pushState");
    });
  };
  const letters = useLetters({
    messages: messages.body?.messages ?? [], stale: messages.stale, ask: askForLetter, open: openLetter,
    onReady: ({ id, companyId }) => {
      if (tab === "messages" && !written) return openLetter(id);
      setTold({ text: <>{say("Szkic wiadomości jest gotowy", "The draft of the message is ready")}: <span lang="pl">{companies.find((one) => one.id === companyId)?.name}</span>.</>, stays: true, action: { label: say("Otwórz szkic", "Open the draft"), run: () => openLetter(id) } });
    },
    onMissing: () => setTold({ text: say("Agent skończył, ale nie ma nowego szkicu. Zobacz jego odpowiedź.", "The agent has finished, but there is no new draft. See its answer."), stays: true }),
  });
  const answered = (busy: boolean) => { refresh(); letters.settle(busy); };
  latestAnswered.current = answered;

  const pair: ScopeProps = { companies, months: office.body?.months ?? [], company, month, onScope: (change) => move({ ...change, invoice: "", finding: "", message: "" }, "replaceState") };
  const title = `${companies.find(({ id }) => id === company)?.name ?? say("Wszystkie firmy", "All companies")}, ${month ? format.month(month) : say("wszystkie miesiące", "all months")}`;
  const names: Record<Exclude<Tab, "start">, string> = { month: say("Miesiąc", "Month"), queue: say("Po kolei", "One by one"), report: say("Raport", "Report"), messages: say("Wiadomość", "Message"), add: say("Dodaj faktury", "Add invoices") };
  const back = { isFar: !!from, back: backs[from?.tab ?? "month"], onBack: () => (from ? leave(() => { setAsked(false); setTold(null); changeAddress(new URLSearchParams(from.address), "pushState"); }) : move({ invoice: "", finding: "" })) };
  const [busy, undecided] = [imports.working + files.sending, imports.imports.filter(waitsForPerson).length];
  const counts: Partial<Record<Tab, string>> = {
    messages: letters.unsent ? `, ${say("szkice", "drafts")}: ${letters.unsent}` : "",
    queue: cases?.length ? `: ${cases.length}` : "",
    add: busy ? `, ${say("w toku", "at work")}: ${busy}` : undecided ? `, ${say("do decyzji", "to decide")}: ${undecided}` : "",
  };
  const problem = office.error ?? list.error ?? found.error;
  const next = cases?.find(({ key }) => key !== invoice);

  return (
    <Acts.Provider value={acts}>
      <div className={host ? "workspace framed" : "workspace"}>
        {!host && <TopBar />}
        {isApp ? <p className="slip">{busy ? <span role="status">{say("Czytam pliki", "Reading files")}: {busy}</span> : null}<small className="demo">{say("Dane są zmyślone", "All data is made up")}</small></p> : <nav className="tabs" aria-label={say("Widok", "View")}>
          {(Object.keys(names) as (keyof typeof names)[]).map((one) => <button key={one} type="button" aria-current={tab === one ? "page" : undefined} onClick={() => turn(one)}>{names[one]}{counts[one]}</button>)}
          <small className="demo">{say("Dane są zmyślone", "All data is made up")}</small>
        </nav>}
        {problem && <p role="alert" className="error bar">{problem} <button type="button" className="s" onClick={refresh}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        <main>
          {tab === "start" ? (
            <StartView cases={begun.current} busy={!cases || sums.stale} quiet={asked} everywhere={company ? found.body?.matters ?? null : null} isEmpty={!!list.body && !list.body.invoices.length && !begun.current?.length} companies={companies} company={company} sums={sums.body}
              error={sums.error && <p role="alert" className="error bar">{sums.error} <button type="button" className="s" onClick={sums.again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
              onCompany={(id) => move({ company: id }, "replaceState")} onMonth={(one) => move({ month: one }, "replaceState")}
              onCase={(key) => { if (key) queue.begin(key); move({ ...CLEAR, tab: "queue", month: "" }); }} onInvoice={(id) => open(id)} onReport={(id, of) => move({ ...CLEAR, company: id, month: of, report: "1" })} onAdd={() => turn("add")} />
          ) : tab === "month" ? (
            <div className={opened ? "desk has" : "desk"}>
              {list.body && found.body ? (
                <List {...pair} {...list.body} findings={found.body.findings} cases={listed} filters={filters} loading={list.waiting || found.waiting} opened={invoice ?? finding} csv={`/api/invoices/csv?${new URLSearchParams([...scope, ...(filters.source ? [["source", filters.source]] : [])])}`}
                  onFilter={({ sought, shown, source }) => {
                    if (sought !== undefined) setSought(sought);
                    if (shown !== undefined || source !== undefined) move({ invoice: "", finding: "", ...(shown !== undefined && { state: shown }), ...(source !== undefined && { source: source ?? "" }) }, "replaceState");
                  }}
                  onFinding={(id) => { setFrom(null); move({ ...CLEAR, finding: id }); }} onQueue={() => turn("queue")} onAdd={() => turn("add")} onRestore={() => leave(() => restoring.current?.showModal())} />
              ) : !problem && <div className="l sk on-desk" role="status" aria-label={say("Wczytuję faktury", "Loading the invoices")}><i /><i /><i /><i /></div>}
              <div className="d">
                {invoice ? (
                  <InvoiceView key={invoice} id={invoice} companies={companies} version={version} point={point} quiet={asked} {...back} letterOf={letters.letterOf}
                    onDeleted={() => {
                      setAsked(false);
                      setFrom(null);
                      go({ invoice: "", finding: "" }, "replaceState");
                      imports.again();
                      setTold({ text: say("Faktura i plik są usunięte.", "The invoice and the file are deleted.") });
                      refresh();
                    }}
                    next={next && <button type="button" className="main next" onClick={() => (next.invoice ? open(next.key) : move({ ...CLEAR, finding: next.key }))}>{say("Następna sprawa", "The next matter")}: <span lang="pl">{(next.invoice ?? next.finding).partner || say("bez nazwy", "no name")}</span></button>} />
                ) : finding ? (
                  found.body && <FindingView finding={found.body.findings.find(({ id }) => id === finding)} company={companies.find(({ id }) => id === found.body!.findings.find((one) => one.id === finding)?.companyId)?.name} {...back} letterOf={letters.letterOf} />
                ) : cases && <Start title={title} cases={cases} invoices={list.body!.invoices} onFinding={(id) => { setFrom(null); move({ ...CLEAR, finding: id }); }} onQueue={() => turn("queue")} onReport={() => turn("report")} />}
              </div>
            </div>
          ) : tab === "queue" ? (
            <QueueView queue={queue} title={title} everywhere={company || month ? found.body?.matters ?? null : null} companies={companies} version={version} loading={!cases} quiet={asked} letterOf={letters.letterOf} onReport={() => turn("report")} onList={() => turn("month")} />
          ) : tab === "report" ? (
            <ReportView path={company && month ? `reports?${scope}` : null} version={version} quiet={asked} host={hub}><Scope {...pair} /></ReportView>
          ) : tab === "add" ? (
            <AddView {...imports} files={files} companies={companies} asked={address.get("import")} onAsk={(id) => move({ ...CLEAR, ...(id ? { import: id } : { tab: "add" }) })} />
          ) : written ? (
            <MessageView key={written} id={written} version={version} quiet={asked} onKeep={hub && hub.keep}>
              {before?.message === written && <button type="button" className="txt back" onClick={() => leave(() => { setAsked(false); setTold(null); changeAddress(new URLSearchParams(before.address), "pushState"); })}>{before.label}</button>}
              <button type="button" className="txt back" onClick={() => turn("messages")}>{say("Wszystkie wiadomości", "All messages")}</button>
            </MessageView>
          ) : (
            <Messages messages={(messages.body?.messages ?? []).filter((one) => (!company || one.companyId === company) && (!month || !one.month || one.month === month))} companies={companies} loading={messages.waiting} onOpen={(message) => move({ ...CLEAR, message })} letter={letters.letterOf(company, month)}><Scope {...pair} /></Messages>
          )}
        </main>
        {!host && <Ask wanted={wanted} onAnswer={answered} onOpen={open} onView={(view, report) => show(view, "pushState", report)} />}
        <Toast told={told} onClose={() => setTold(null)} />
        <RestoreDialog dialog={restoring} onRestored={() => {
          go({ ...CLEAR, company: "", month: "", state: "", source: "" }, "replaceState");
          setSought("");
          imports.again();
          setTold({ text: say("Dane przykładowe są znowu takie jak na początku.", "The demo data is again as it was at the start.") });
          refresh();
        }} />
        <LeaveDialog />
      </div>
    </Acts.Provider>
  );
}
