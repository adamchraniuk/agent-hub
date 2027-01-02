import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Case } from "../../../shared/cases";
import { type Company, type DueDay, type InvoiceSummary, type Outside, type StartSums, STOPS_APPROVAL, type Twice } from "../../../shared/types";
import { caseLine, caseName, caseQuestion } from "./caseWords";
import { casesName, categoryName, findingTitle, formats, numberName, sourceName } from "./words";

const NEXT = 6;
const DAYS = 10;
/** A day with more payments than this shows the two largest and folds the rest. */
const APART = 3;
const CATEGORIES = 2;
const COMPANIES = 8;
const DAY_MS = 86_400_000;

type Say = ReturnType<typeof useSay>;
const totalOf = (all: { gross: number }[]) => all.reduce((sum, { gross }) => sum + gross, 0);
function counted(say: Say, count: number, one: string, few: string, many: string, english: string, englishMany = `${english}s`): string {
  const form = new Intl.PluralRules("pl").select(count);
  return `${count} ${say(form === "one" ? one : form === "few" ? few : many, count === 1 ? english : englishMany)}`;
}
const invoicesName = (say: Say, count: number) => counted(say, count, "faktura", "faktury", "faktur", "invoice");

interface Props {
  /** Of the chosen Company, or of all. Null as long as they are not known. */
  cases: Case[] | null;
  /** The numbers are still those of before. */
  busy: boolean;
  /** Opened without a click here, so the focus stays where it is. */
  quiet: boolean;
  /** In the whole Office, when a Company is chosen. */
  everywhere: number | null;
  isEmpty: boolean;
  companies: Company[];
  company: string | null;
  sums: StartSums | undefined;
  error: ReactNode;
  onCompany: (id: string) => void;
  onMonth: (month: string) => void;
  /** To the queue, which begins at this matter. */
  onCase: (key?: string) => void;
  onInvoice: (id: string) => void;
  onReport: (company: string, month: string) => void;
  onAdd: () => void;
}

/** The first place of the app: what waits, what is to be paid, what a month cost and what came last. Every number comes counted from the API. */
export function StartView({ cases, busy, quiet, everywhere, isEmpty, companies, company, sums, error, onCompany, onMonth, onCase, onInvoice, onReport, onAdd }: Props) {
  const say = useSay();
  const language = useLanguage();
  const title = useRef<HTMLHeadingElement>(null);
  const isReady = !!cases;
  useEffect(() => { if (isReady && !quiet) title.current?.focus(); }, [isReady]);
  const nameOf = (id: string) => companies.find((one) => one.id === id)?.name ?? "";
  const today = sums && new Date(sums.today).toLocaleDateString(localeOf(language), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const pick = companies.length > 1 && (
    <select aria-label={say("Firma", "Company")} value={company ?? ""} onChange={({ target }) => onCompany(target.value)}>
      <option value="">{say("Wszystkie firmy", "All companies")}</option>
      {companies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
  if (!cases) return <section className="step on-desk beginning">{error ? <div className="pad">{error}</div> : <div className="sk" role="status" aria-label={say("Wczytuję start", "Loading the start")}><i /><i /><i /></div>}</section>;
  if (isEmpty) {
    return (
      <section className="step on-desk beginning" aria-label={say("Start", "Start")} aria-busy={busy}>
        <div className="pad">
          <header><h2 ref={title} tabIndex={-1}>{company ? say("Ta firma nie ma jeszcze żadnej faktury", "This company has no invoice yet") : say("Nie ma jeszcze żadnej faktury", "There is no invoice yet")}</h2>{pick}</header>
          <div className="blank"><p>{say("Dodaj PDF, zdjęcie albo plik XML z KSeF. Firmę założysz z pierwszej faktury.", "Add a PDF, a photo or an XML file from KSeF. The first invoice can open its company.")}</p><div className="row"><button type="button" className="main" onClick={onAdd}>{say("Dodaj faktury", "Add invoices")}</button></div></div>
        </div>
      </section>
    );
  }
  const [first, ...rest] = cases;
  const waits = new Intl.PluralRules("pl").select(cases.length) === "few" ? "czekają" : "czeka";
  return (
    <section className="step on-desk beginning" aria-label={say("Start", "Start")} aria-busy={busy}>
      <div className="pad">
        <header>
          <div>
            <h2 ref={title} tabIndex={-1}>{first ? `${casesName(say, cases.length)} ${say(`${waits} na Twoją decyzję`, `${cases.length === 1 ? "waits" : "wait"} for your decision`)}` : say("Wszystko jest sprawdzone", "Everything is checked")}</h2>
            <p>{[today, everywhere !== null && say(`w całym biurze: ${everywhere}`, `in the whole office: ${everywhere}`)].filter(Boolean).join(" · ")}</p>
          </div>
          {pick}
        </header>
        {first && (
          <div className="first">
            <Pile one={first} more={rest.length} company={nameOf((first.invoice ?? first.finding).companyId)} onOpen={() => onCase(first.key)} />
            <div>
              <div className="row"><button type="button" className="main" onClick={() => onCase()}>{say("Sprawdzaj po kolei", "Check one by one")}</button></div>
              {rest.length > 0 && <ol className="todo" aria-label={say("Następne sprawy", "The next matters")}>{rest.slice(0, NEXT).map((one) => (
                <li key={one.key}><button type="button" onClick={() => onCase(one.key)}><b lang="pl">{caseName(say, one)}</b><span>{caseLine(say, language, one)}</span></button></li>
              ))}</ol>}
              {rest.length > NEXT && <p className="q">{say(`i jeszcze ${casesName(say, rest.length - NEXT)}`, `and ${rest.length - NEXT} more`)}</p>}
            </div>
          </div>
        )}
        {error}
        {sums && <Payments key={company} {...sums} nameOf={nameOf} withCompany={!company} onInvoice={onInvoice} />}
        {sums && <Costs {...sums} nameOf={nameOf} onInvoice={onInvoice} onMonth={onMonth} onReport={onReport} onAdd={onAdd} />}
      </div>
    </section>
  );
}

/** The matter on top as a document, with the others under it. It is one button, so it holds only words. */
function Pile({ one, more, company, onOpen }: { one: Case; more: number; company: string; onOpen: () => void }) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const { invoice, finding } = one;
  const unread = (name: InvoiceSummary["unsure"][number]) => invoice!.unsure.includes(name);
  const notRead = say("nie odczytano", "not read");
  const stops = one.open.find(({ kind }) => STOPS_APPROVAL.includes(kind)) ?? one.open[0];
  const sheet = invoice ? (
    <>
      <span className="title"><span>{invoice.direction === "sales" ? say("Faktura sprzedaży", "Sales invoice") : say("Faktura kosztowa", "Cost invoice")}</span><b>{numberName(say, invoice)}</b></span>
      <span className="values">
        <span><small>{say("Wystawiona", "Issued")}</small>{unread("issuedOn") ? notRead : format.day(invoice.issuedOn)}</span>
        <span><small>{say("Termin płatności", "Payment due")}</small>{unread("dueOn") ? notRead : invoice.dueOn ? format.day(invoice.dueOn) : say("nie podano", "not given")}</span>
        <span><small>{invoice.direction === "sales" ? say("Nabywca", "Buyer") : say("Sprzedawca", "Seller")}</small><span lang="pl">{caseName(say, one)}</span></span>
        <span><small>{say("Firma", "Company")}</small><span lang="pl">{company}</span></span>
      </span>
      <span className="whole"><span>{say("Brutto", "Gross")}</span><b className="num">{unread("gross") || unread("currency") ? notRead : format.money(invoice.gross, invoice.currency)}</b></span>
    </>
  ) : (
    <>
      <span className="title"><span>{findingTitle(say, finding.kind)}</span><b lang="pl">{caseName(say, one)}</b></span>
      <span className="values">{finding.month && <span><small>{say("Miesiąc", "Month")}</small>{format.month(finding.month)}</span>}<span><small>{say("Firma", "Company")}</small><span lang="pl">{company}</span></span></span>
    </>
  );
  return (
    <button type="button" className={`pile p${Math.min(2, more)}`} aria-label={`${say("Otwórz sprawę", "Open the matter")}: ${caseQuestion(say, language, one)} ${caseName(say, one)}`} onClick={onOpen}>
      <span className={finding?.kind === "missing" ? "face absent" : "face"}>{sheet}{stops && <span className="strip"><b>{findingTitle(say, stops.kind)}</b>{caseLine(say, language, { ...one, open: [stops] })}</span>}</span>
    </button>
  );
}

/** Said beside a sum, until a person rejects one of the two or closes the Finding. */
function Doubled({ twice, onInvoice }: { twice: Twice[]; onInvoice: (id: string) => void }) {
  const say = useSay();
  if (!twice.length) return null;
  return <p className="twice"><b>{say("Uwaga, ta suma może liczyć dwa razy", "Careful, this sum may count twice")}:</b> {twice.map((one, at) => <span key={one.id}>{at > 0 && ", "}<button type="button" className="txt" onClick={() => onInvoice(one.id)}><span lang="pl">{one.partner}</span> {numberName(say, one)}</button></span>)}. {say("Tak jest, dopóki nie odrzucisz jednej z faktur albo nie zamkniesz uwagi.", "It stays so until you reject one of the invoices or close the finding.")}</p>;
}

/** Each currency apart. */
function LeftOut({ outside }: { outside: Outside[] }) {
  const say = useSay();
  const format = formats(useLanguage());
  if (!outside.length) return null;
  return <p className="q">{say("Poza zakresem asystenta i nie ma ich w tych kwotach", "Out of the assistant's scope and not in these amounts")}: {outside.map(({ currency, gross, invoices }) => `${currency ? format.money(gross, currency) : say("kwota nieodczytana", "amount not read")} (${invoicesName(say, invoices)})`).join(", ")}.</p>;
}

function Payments({ today, payments: { days, late, undated, waiting, outside, twice }, nameOf, withCompany, onInvoice }: StartSums & { nameOf: (id: string) => string; withCompany: boolean; onInvoice: (id: string) => void }) {
  const say = useSay();
  const language = useLanguage();
  const format = formats(language);
  const [all, setAll] = useState(false);
  const shown = all || days.length <= DAYS + 1 ? days : days.slice(0, DAYS);
  const hidden = days.slice(shown.length);
  const from = new Intl.RelativeTimeFormat(localeOf(language), { numeric: "auto" });
  const short = (day: string) => new Date(day).toLocaleDateString(localeOf(language), { day: "numeric", month: "short", timeZone: "UTC", ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) });
  const slip = ({ id, gross, partner, companyId }: DueDay["invoices"][number]) => <button key={id} type="button" onClick={() => onInvoice(id)}><b className="num">{format.money(gross)}</b><small lang="pl">{partner}</small>{withCompany && <small lang="pl">{nameOf(companyId)}</small>}</button>;
  return (
    <section aria-labelledby="due">
      <h3 id="due">{say("Koszty bez odnotowanej zapłaty", "Costs with no payment noted")}</h3>
      {late > 0 && <p className="q">{say("Termin minął", "Past the day of payment")}: <span className="num">{format.money(late)}</span></p>}
      {days.length ? (
        <ol className="cord" aria-label={say("Koszty bez odnotowanej zapłaty według terminu", "Costs with no payment noted, by the day of payment")}>
          {shown.map(({ dueOn, invoices, gross }) => {
            const open = invoices.length > APART ? invoices.slice(0, 2) : invoices;
            const folded = invoices.slice(open.length);
            return (
              <li key={dueOn} className={dueOn < today ? "late" : undefined}>
                <p><b>{short(dueOn)}</b>, {from.format(Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY_MS), "day")}{invoices.length > 1 && <small>{say("razem", "together")} <span className="num">{format.money(gross)}</span></small>}</p>
                <div className="due">{open.map(slip)}{folded.length > 0 && <details><summary>{say("i jeszcze", "and")} {folded.length}{say("", " more")}, <span className="num">{format.money(totalOf(folded))}</span></summary>{folded.map(slip)}</details>}</div>
              </li>
            );
          })}
          {hidden.length > 0 && <li><p><b>{say("Później", "Later")}</b></p><div className="due"><button type="button" onClick={() => setAll(true)}><b className="num">{format.money(totalOf(hidden))}</b><small>{say("i jeszcze", "and")} {counted(say, hidden.length, "termin", "terminy", "terminów", "more day")}, {say("pokaż", "show")}</small></button></div></li>}
        </ol>
      ) : <p className="q">{say("Nie ma takich kosztów z terminem płatności.", "There are no such costs with a day of payment.")}</p>}
      <Doubled twice={twice} onInvoice={onInvoice} />
      {undated > 0 && <p className="q">{say("Bez terminu na dokumencie, więc nie ma ich wyżej", "Without a day of payment on the document, so not shown above")}: {invoicesName(say, undated)}.</p>}
      {waiting > 0 && <p className="q">{say("Czekają na uzupełnienie i nie ma ich w tych kwotach", "Wait for values to fill in and are not in these amounts")}: {invoicesName(say, waiting)}.</p>}
      <LeftOut outside={outside} />
    </section>
  );
}

type CostsProps = StartSums & { nameOf: (id: string) => string; onInvoice: (id: string) => void; onMonth: (month: string) => void; onReport: (company: string, month: string) => void; onAdd: () => void };
function Costs({ costs: { month, months, companies, gross, waiting, outside, twice }, added, nameOf, onInvoice, onMonth, onReport, onAdd }: CostsProps) {
  const say = useSay();
  const format = formats(useLanguage());
  const account = ({ id, gross, categories }: StartSums["costs"]["companies"][number]) => (
    <li key={id}><button type="button" onClick={() => onReport(id, month!)}>
      <span><b lang="pl">{nameOf(id)}</b><i /><b className="num">{format.money(gross)}</b></span>
      <small>{categories.slice(0, CATEGORIES).map(({ category, gross }) => `${categoryName(say)[category]} ${format.money(gross)}`).join(", ")}{categories.length > CATEGORIES && ` ${say("i", "and")} ${counted(say, categories.length - CATEGORIES, "inna kategoria", "inne kategorie", "innych kategorii", "other category", "other categories")}`}</small>
    </button></li>
  );
  const folded = companies.length > COMPANIES + 1 ? companies.slice(COMPANIES) : [];
  return (
    <div className="book">
      <section aria-labelledby="costs">
        <header>
          <h3 id="costs">{month ? `${say("Koszty brutto", "Gross costs")}: ${format.month(month)}` : say("Koszty", "Costs")}</h3>
          {month && <select aria-label={say("Miesiąc kosztów", "Month of the costs")} value={month} onChange={({ target }) => onMonth(target.value)}>{(months.includes(month) ? months : [month, ...months]).map((one) => <option key={one} value={one}>{format.month(one)}</option>)}</select>}
        </header>
        {companies.length ? (
          <>
            <ul className="accounts" aria-label={say("Koszty według firm", "Costs by company")}>{companies.slice(0, companies.length - folded.length).map(account)}</ul>
            {folded.length > 0 && <details className="more"><summary>{say("i jeszcze", "and")} {counted(say, folded.length, "firma", "firmy", "firm", "more company", "more companies")}, <span className="num">{format.money(totalOf(folded))}</span></summary><ul className="accounts">{folded.map(account)}</ul></details>}
            <p className="sum"><span>{say("Razem brutto", "Total, gross")}</span><b className="num">{format.money(gross)}</b></p>
          </>
        ) : <p className="q">{month ? say("W tym miesiącu nie ma kosztów.", "There are no costs in this month.") : say("Nie ma jeszcze kosztów.", "There are no costs yet.")}</p>}
        <Doubled twice={twice} onInvoice={onInvoice} />
        {waiting > 0 && <p className="q">{say("Czekają na uzupełnienie i nie ma ich w tej sumie", "Wait for values to fill in and are not in this sum")}: {invoicesName(say, waiting)}.</p>}
        <LeftOut outside={outside} />
      </section>
      <section aria-labelledby="added">
        <h3 id="added">{say("Ostatnio dodane", "Last added")}</h3>
        {added.length ? (
          <ul className="added">{added.map((one) => <li key={one.id}><button type="button" onClick={() => onInvoice(one.id)}><span><b lang="pl">{one.partner || say("Nie odczytano nazwy", "The name was not read")}</b><small>{numberName(say, one)}, {sourceName(say)[one.source]}</small></span><span className="num">{one.unsure.includes("gross") || one.unsure.includes("currency") ? say("nie odczytano", "not read") : format.money(one.gross, one.currency)}</span></button></li>)}</ul>
        ) : <><p className="q">{say("Nic jeszcze nie dodano.", "Nothing has been added yet.")}</p><button type="button" className="s" onClick={onAdd}>{say("Dodaj faktury", "Add invoices")}</button></>}
      </section>
    </div>
  );
}
