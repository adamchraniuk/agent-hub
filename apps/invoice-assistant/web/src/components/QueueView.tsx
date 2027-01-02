import { useLanguage, useSay } from "language/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import type { Company, Invoice } from "../../../shared/types";
import { useActs } from "./acts";
import type { Case } from "../../../shared/cases";
import { caseQuestion } from "./caseWords";
import { DecideBar } from "./DecideBar";
import { EmptySheet } from "./EmptySheet";
import { FindingCard } from "./FindingCard";
import { InvoiceBody } from "./InvoiceBody";
import { leave } from "./leaving";
import { StateTag } from "./Tags";
import { useInvoice } from "./useInvoice";
import type { LetterOf } from "./useLetters";
import type { useQueue } from "./useQueue";
import { numberName } from "./words";

interface Props {
  queue: ReturnType<typeof useQueue>;
  title: string;
  /** In the whole Office, as the hub counts them, when this queue is only of a Company or a month. */
  everywhere: number | null;
  companies: Company[];
  version: number;
  loading: boolean;
  quiet: boolean;
  letterOf: LetterOf;
  onReport: () => void;
  onList: () => void;
}

/** One matter at a time, until none is left. */
export function QueueView({ queue, title, everywhere, companies, version, loading, quiet, letterOf, onReport, onList }: Props) {
  const say = useSay();
  const { current, done, index, total, left } = queue;
  const view = useRef<HTMLElement>(null);
  const first = useRef(quiet);
  const key = current?.key ?? "";
  useEffect(() => {
    if (loading) return;
    view.current?.scrollTo(0, 0);
    if (!first.current) view.current?.querySelector<HTMLElement>("h2")?.focus();
    first.current = false;
  }, [key, loading]);
  if (loading) return <div className="sk" role="status" aria-label={say("Wczytuję sprawy", "Loading the matters")}><i /><i /><i /></div>;

  const at = done + index;
  const rest = everywhere !== null ? say(`w całym biurze: ${everywhere}`, `in the whole office: ${everywhere}`) : done ? say(`zostało: ${left}`, `left: ${left}`) : "";
  const progress = (
    <div className="prog">
      <span>{current ? `${say("Sprawa", "Matter")} ${at + 1} ${say("z", "of")} ${total}` : say("Gotowe", "Done")}{rest && <small> · {rest}</small>}</span>
      <progress aria-label={say("Załatwione sprawy", "Settled matters")} max={Math.max(1, total)} value={current ? done : Math.max(1, total)} />
    </div>
  );
  const later = left > 1 && <button type="button" onClick={() => leave(queue.later)}>{say("Zostaw na później", "Leave for later")}</button>;
  return (
    <section ref={view} className="step on-desk" aria-label={say("Po kolei", "One by one")}>
      {!current ? (
        <div className="pad">
          {progress}
          <h2 tabIndex={-1}>{say("Wszystko sprawdzone", "Everything is checked")}</h2>
          <p>{title}. {total > 0 && `${say("Załatwione sprawy", "Settled matters")}: ${total}.`}</p>
          <div className="row"><button type="button" className="main" onClick={onReport}>{say("Pokaż raport miesiąca", "Show the month report")}</button><button type="button" onClick={onList}>{say("Wróć do listy", "Back to the list")}</button></div>
        </div>
      ) : current.invoice
        ? <InvoiceCase key={key} one={current} companies={companies} version={version} view={view} progress={progress} later={later} letterOf={letterOf} />
        : <FindingCase key={key} one={current} company={companies.find(({ id }) => id === current.finding.companyId)?.name} progress={progress} later={later} letterOf={letterOf} />}
    </section>
  );
}

interface CaseProps {
  one: Case;
  progress: ReactNode;
  later: ReactNode;
  letterOf: LetterOf;
}

function FindingCase({ one, company, progress, later, letterOf }: CaseProps & { company?: string }) {
  const say = useSay();
  const language = useLanguage();
  const finding = one.finding!;
  return (
    <>
      <div className="pad">
        {progress}
        <h2 tabIndex={-1}>{caseQuestion(say, language, one)}</h2>
        <p className="q" lang="pl">{company}</p>
        {finding.kind === "missing" ? <EmptySheet finding={finding} company={company} letter={letterOf(finding.companyId, finding.month)} /> : <FindingCard finding={finding} letter={letterOf(finding.companyId, finding.month)} />}
      </div>
      {later && <div className="end">{later}</div>}
    </>
  );
}

function InvoiceCase({ one, companies, version, view, progress, later, letterOf }: CaseProps & { companies: Company[]; version: number; view: RefObject<HTMLElement | null> }) {
  const say = useSay();
  const language = useLanguage();
  const acts = useActs();
  const { body, error, again } = useInvoice(one.key, version);
  const [editing, setEditing] = useState(false);
  const [trial, setTrial] = useState(false);
  const summary = one.invoice!;
  const month = (invoice: Invoice) => (invoice.unsure.includes("issuedOn") ? null : invoice.issuedOn.slice(0, 7));
  return (
    <>
      <div className="pad">
        {progress}
        <h2 tabIndex={-1}>{caseQuestion(say, language, one, body?.state ?? summary.state)}</h2>
        <div className="head">
          <p><b lang="pl">{summary.partner}</b> {numberName(say, summary)} <button type="button" className="txt" onClick={() => acts.open(summary.id)}>{say("Otwórz na liście", "Open on the list")}</button></p>
          <StateTag state={body?.state ?? summary.state} />
        </div>
        {error && <p role="alert" className="error">{error} <button type="button" className="s" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        {!body && !error && <p className="q">{say("Wczytuję fakturę…", "Loading the invoice…")}</p>}
        {body && <InvoiceBody invoice={body} companies={companies} view={view} editing={editing && body.state === "to_check"} trial={trial} onEdit={setEditing} letter={letterOf(body.companyId, month(body))} />}
      </div>
      {body && !(editing && body.state === "to_check") && <DecideBar invoice={body} trial={trial} onTrial={setTrial}>{later}</DecideBar>}
    </>
  );
}
