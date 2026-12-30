"use client";

import { useLanguage, useSay } from "language/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type FindingList, type InvoiceList, type MessageList, type Office, SOURCES, type View } from "../../../shared/types";
import { Acts, type Open, type Told, useMakeActs } from "./acts";
import { AddView, useSending, waitsForPerson } from "./AddView";
import { Ask } from "./Ask";
import { casesOf } from "./cases";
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
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";
import { changeAddress, useAddress } from "./useAddress";
import { useAnswer } from "./useAnswer";
import { useHost } from "./useHost";
import { useImports } from "./useImports";
import { useQueue } from "./useQueue";
import { formats } from "./words";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

type Tab = "month" | "queue" | "report" | "messages" | "add";
type Name = "company" | "month" | "state" | "source" | "tab" | "invoice" | "finding" | "report" | "message" | "import";
type Changes = Partial<Record<Name, string>>;
/** What stands in the way of another view. The Company, the month and the filters stay. */
const CLEAR: Changes = { tab: "", invoice: "", finding: "", report: "", message: "", import: "" };

/** An address with an Invoice shows it on the desk, whatever else it names. */
function tabOf(address: URLSearchParams): Tab {
  const tab = address.get("tab");
  if (address.get("import") || tab === "add") return "add";
  if (address.get("invoice") || address.get("finding")) return "month";
  if (address.get("message") || tab === "messages") return "messages";
  if (address.get("report") === "1") return "report";
  return tab === "queue" ? "queue" : "month";
}

/** The address holds what is shown, so that a link, "back" and the hub can open the same view. `host` is the hub when the screen stands in its frame. */
export function Workspace({ host }: { host: string | null }) {
  const say = useSay();
  const format = formats(useLanguage());
  const address = useAddress();
  const [told, setTold] = useState<Told | null>(null);
  const [version, setVersion] = useState(0);
  const [point, setPoint] = useState<Point | null>(null);
  const [sought, setSought] = useState("");
  const [wanted, setWanted] = useState<{ text: string } | null>(null);
  /** The view from which the person opened an Invoice. */
  const [from, setFrom] = useState<{ tab: Tab; address: string } | null>(null);
  /** What the hub or an answer shows must not take the focus from the field in which the person writes. */
  const [asked, setAsked] = useState(true);
  const restoring = useRef<HTMLDialogElement>(null);

  const [company, named] = [address.get("company"), address.get("month")];
  const month = named && MONTH.test(named) ? named : null;
  const scope = new URLSearchParams([...(company ? [["company", company]] : []), ...(month ? [["month", month]] : [])]);
  const tab = tabOf(address);
  const [invoice, finding, written] = [address.get("invoice"), address.get("finding"), address.get("message")];
  const filters: Filters = { shown: shownOf(address.get("state")), source: SOURCES.find((one) => one === address.get("source")) ?? null, sought };

  const office = useAnswer<Office>("office", version);
  const list = useAnswer<InvoiceList>(`invoices?${scope}`, version);
  const found = useAnswer<FindingList>(`findings?${scope}`, version);
  const messages = useAnswer<MessageList>(`messages?${scope}`, version);
  const refresh = () => setVersion((n) => n + 1);
  const imports = useImports(refresh);
  const files = useSending(imports.again);
  const companies = office.body?.companies ?? [];
  const isLoaded = !!list.body && !!found.body && !list.waiting && !found.waiting;
  const listed = useMemo(() => (list.body && found.body ? casesOf(list.body.invoices, found.body.findings) : []), [list.body, found.body]);
  /** Null while the answers may still be about another Company or month. */
  const cases = isLoaded ? listed : null;
  const queue = useQueue(cases, String(scope));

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
  const turn = (to: Tab) => move({ ...CLEAR, ...(to === "report" ? { report: "1" } : to === "month" ? {} : { tab: to }) });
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
  const hub = useHost(host, { onAnswer: refresh, onView: (view) => show(view, "replaceState") });
  const acts = useMakeActs({ refresh, tell: setTold, open, isStale: list.stale });

  // A report of a guest that went to an account with an Office of its own names a Company that is not there.
  const gone = !!office.body && !!company && !companies.some(({ id }) => id === company);
  useEffect(() => { if (gone) go({ ...CLEAR, company: "" }, "replaceState"); }, [gone]);

  const opened = invoice ? `invoice-${invoice}` : finding ? `finding-${finding}` : null;
  const last = useRef(opened);
  useEffect(() => {
    if (last.current && !opened && !asked && tab === "month") document.getElementById(last.current)?.focus();
    last.current = opened;
  }, [opened]);

  /** Opens the draft that is there, or asks the agent for one. */
  const write = (company: string | null, month: string | null) => {
    const draft = messages.body?.messages.find((one) => one.companyId === company && one.month === month && !one.sentAt);
    if (draft) return move({ ...CLEAR, message: draft.id });
    const name = companies.find(({ id }) => id === company)?.name;
    const text = [
      say("Napisz wiadomość do firmy", "Write a message to the company"), name && ` ${name}`,
      say(" o tym, co trzeba wyjaśnić", " about what has to be cleared up"), month && say(` za ${format.month(month)}`, ` for ${format.month(month)}`), ".",
    ].filter(Boolean).join("");
    leave(() => (hub ? hub.ask(text) : setWanted({ text })));
  };

  const pair: ScopeProps = { companies, months: office.body?.months ?? [], company, month, onScope: (change) => move({ ...change, invoice: "", finding: "", message: "" }, "replaceState") };
  const title = `${companies.find(({ id }) => id === company)?.name ?? say("Wszystkie firmy", "All companies")}, ${month ? format.month(month) : say("wszystkie miesiące", "all months")}`;
  const names: Record<Tab, string> = { month: say("Miesiąc", "Month"), queue: say("Po kolei", "One by one"), report: say("Raport", "Report"), messages: say("Wiadomość", "Message"), add: say("Dodaj faktury", "Add invoices") };
  const backs: Record<Tab, string> = {
    month: say("Wróć do listy", "Back to the list"), queue: say("Wróć do sprawy", "Back to the matter"), report: say("Wróć do raportu", "Back to the report"),
    messages: say("Wróć do wiadomości", "Back to the message"), add: say("Wróć do dodawania", "Back to adding"),
  };
  const back = { isFar: !!from, back: backs[from?.tab ?? "month"], onBack: () => (from ? leave(() => { setAsked(false); setTold(null); changeAddress(new URLSearchParams(from.address), "pushState"); }) : move({ invoice: "", finding: "" })) };
  const [busy, undecided] = [imports.working + files.sending, imports.imports.filter(waitsForPerson).length];
  const counts: Partial<Record<Tab, string>> = {
    queue: cases?.length ? `: ${cases.length}` : "",
    add: busy ? `, ${say("w toku", "at work")}: ${busy}` : undecided ? `, ${say("do decyzji", "to decide")}: ${undecided}` : "",
  };
  const problem = office.error ?? list.error ?? found.error;
  const next = cases?.find(({ key }) => key !== invoice);

  return (
    <Acts.Provider value={acts}>
      <div className={host ? "workspace framed" : "workspace"}>
        {!host && <TopBar />}
        <nav className="tabs" aria-label={say("Widok", "View")}>
          {(Object.keys(names) as Tab[]).map((one) => <button key={one} type="button" aria-current={tab === one ? "page" : undefined} onClick={() => turn(one)}>{names[one]}{counts[one]}</button>)}
          <small className="demo">{say("Dane są zmyślone", "All data is made up")}</small>
        </nav>
        {problem && <p role="alert" className="error bar">{problem} <button type="button" className="s" onClick={refresh}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        <main>
          {tab === "month" ? (
            <div className={opened ? "desk has" : "desk"}>
              {list.body && found.body ? (
                <List {...pair} {...list.body} findings={found.body.findings} cases={listed} filters={filters} loading={list.waiting || found.waiting} opened={invoice ?? finding} csv={`/api/invoices/csv?${new URLSearchParams([...scope, ...(filters.source ? [["source", filters.source]] : [])])}`}
                  onFilter={({ sought, shown, source }) => {
                    if (sought !== undefined) setSought(sought);
                    if (shown !== undefined || source !== undefined) move({ invoice: "", finding: "", ...(shown !== undefined && { state: shown }), ...(source !== undefined && { source: source ?? "" }) }, "replaceState");
                  }}
                  onFinding={(id) => { setFrom(null); move({ ...CLEAR, finding: id }); }} onQueue={() => turn("queue")} onAdd={() => turn("add")} onRestore={() => leave(() => restoring.current?.showModal())} />
              ) : !problem && <div className="l sk" role="status" aria-label={say("Wczytuję faktury", "Loading the invoices")}><i /><i /><i /><i /></div>}
              <div className="d">
                {invoice ? (
                  <InvoiceView key={invoice} id={invoice} companies={companies} version={version} point={point} quiet={asked} {...back} onWrite={write}
                    next={next && <button type="button" className="main" onClick={() => (next.invoice ? open(next.key) : move({ ...CLEAR, finding: next.key }))}>{say("Następna sprawa", "The next matter")}: <span lang="pl">{(next.invoice ?? next.finding).partner || say("bez nazwy", "no name")}</span></button>} />
                ) : finding ? (
                  found.body && <FindingView finding={found.body.findings.find(({ id }) => id === finding)} company={companies.find(({ id }) => id === found.body!.findings.find((one) => one.id === finding)?.companyId)?.name} {...back} onWrite={() => { const one = found.body!.findings.find(({ id }) => id === finding)!; write(one.companyId, one.month); }} />
                ) : cases && <Start title={title} cases={cases} invoices={list.body!.invoices} onFinding={(id) => { setFrom(null); move({ ...CLEAR, finding: id }); }} onQueue={() => turn("queue")} onReport={() => turn("report")} />}
              </div>
            </div>
          ) : tab === "queue" ? (
            <QueueView queue={queue} title={title} companies={companies} version={version} loading={!cases} quiet={asked} onWrite={write} onReport={() => turn("report")} onList={() => turn("month")} />
          ) : tab === "report" ? (
            <ReportView path={company && month ? `reports?${scope}` : null} version={version} quiet={asked} host={hub}><Scope {...pair} /></ReportView>
          ) : tab === "add" ? (
            <AddView {...imports} files={files} companies={companies} asked={address.get("import")} onAsk={(id) => move({ ...CLEAR, ...(id ? { import: id } : { tab: "add" }) })} />
          ) : written ? (
            <MessageView key={written} id={written} version={version} quiet={asked} onKeep={hub && hub.keep}><button type="button" className="txt back" onClick={() => turn("messages")}>{say("Wszystkie wiadomości", "All messages")}</button></MessageView>
          ) : (
            <Messages messages={messages.body?.messages ?? []} companies={companies} loading={messages.waiting} onOpen={(message) => move({ ...CLEAR, message })} onAsk={() => write(company, month)}><Scope {...pair} /></Messages>
          )}
        </main>
        {!host && <Ask wanted={wanted} onOpen={open} onView={(view, report) => show(view, "pushState", report)} />}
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
