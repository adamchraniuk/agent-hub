import { useLanguage, useSay } from "language/react";
import { type FormEvent, type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { type Finding, type FindingKind, STOPS_APPROVAL, type Sums } from "../../../shared/types";
import { useActs } from "./acts";
import { leave } from "./leaving";
import type { Letter } from "./useLetters";
import { countedFrom, findingTitle, formats, sourceName } from "./words";

interface Props {
  finding: Finding;
  /** The Invoice in which the card stands. */
  here?: string;
  /** With the numbers as the main thing, when it is the only matter on the screen. */
  large?: boolean;
  /** Goes to its place in the Invoice. */
  onPoint?: (kind: FindingKind) => void;
  onCorrect?: () => void;
  letter?: Letter;
}

export function FindingCard({ finding, here, large = false, onPoint, onCorrect, letter }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  const acts = useActs();
  const card = useRef<HTMLElement>(null);
  const [closing, setClosing] = useState(false);
  const { id, kind, closed } = finding;
  const name = findingTitle(say, kind);
  // The card goes away or changes, so the focus moves to the heading above it.
  const change = async (work: Promise<boolean>) => {
    const heading = card.current?.closest(".pad")?.querySelector<HTMLElement>("h2");
    if (await work) {
      setClosing(false);
      heading?.focus();
    }
  };
  /** A model read the values, and it may be the one that is wrong. */
  const isCorrectable = onCorrect && !closed && (kind === "sums" || kind === "tax_id");
  const others = kind === "duplicate" ? finding.copies.filter(({ invoiceId }) => invoiceId !== here) : [];

  return (
    <section ref={card} className={closed ? "issue closed" : `issue ${STOPS_APPROVAL.includes(kind) ? "bad" : ""}`} aria-label={name}>
      <h3>{name}</h3>
      <Values finding={finding} large={large && !closed} />
      {closed && <p>{say("W porządku", "Fine")}: „<span lang="pl">{closed.reason}</span>” <small>{format.day(closed.at)}</small></p>}
      {closing ? <ReasonForm busy={acts.busy} onClose={(reason) => void change(acts.close(id, reason))} onCancel={() => setClosing(false)} /> : (
        <div className="row">
          {isCorrectable && <button type="button" className="main" onClick={onCorrect}>{say("Popraw wartości", "Correct the values")}</button>}
          {letter && !closed && (
            <button type="button" className={isCorrectable || letter.state === "writing" ? undefined : "main"} aria-disabled={letter.state === "writing"} onClick={letter.onWrite}>
              {letter.state === "writing" ? say("Agent pisze szkic…", "The agent is writing a draft…") : letter.state === "draft" ? say("Otwórz szkic", "Open the draft") : say("Napisz do firmy", "Write to the company")}
            </button>
          )}
          {kind === "unpaid" && !closed && here && <button type="button" disabled={acts.busy} onClick={() => void change(acts.pay(here, true))}>{say("Jest zapłacona", "It is paid")}</button>}
          {others.map(({ invoiceId, source }) => <button key={invoiceId} type="button" onClick={() => acts.open(invoiceId, kind)}>{say("Pokaż drugą", "Show the other one")}: {sourceName(say)[source]}</button>)}
          {kind === "missing" && finding.earlier.slice(0, 1).map(({ invoiceId }) => <button key={invoiceId} type="button" onClick={() => acts.open(invoiceId)}>{say("Pokaż ostatnią", "Show the last one")}</button>)}
          {!here && kind !== "missing" && kind !== "duplicate" && finding.invoices.map((invoice) => <button key={invoice} type="button" onClick={() => acts.open(invoice, kind)}>{say("Pokaż na fakturze", "Show in the invoice")}</button>)}
          {onPoint && !closed && <button type="button" onClick={() => onPoint(kind)}>{say("Pokaż miejsce", "Show the place")}</button>}
          {closed
            ? <button type="button" disabled={acts.busy} onClick={() => void change(acts.reopen(id))}>{say("Otwórz ponownie", "Open again")}</button>
            : <button type="button" onClick={() => setClosing(true)}>{say("To jest w porządku…", "This is fine…")}</button>}
        </div>
      )}
      {letter && !closed && (
        <p role="status">
          {letter.state === "writing" && <small>{say("Możesz przejść do następnej sprawy. Powiem, gdy szkic będzie gotowy.", "You can go on to the next matter. I will tell you when the draft is ready.")}</small>}
          {letter.state === "missing" && <small>{say("Nie ma nowego szkicu. Zobacz odpowiedź agenta albo spróbuj ponownie.", "There is no new draft. See the answer of the agent, or try again.")}</small>}
        </p>
      )}
    </section>
  );
}

function ReasonForm({ busy, onClose, onCancel }: { busy: boolean; onClose: (reason: string) => void; onCancel: () => void }) {
  const say = useSay();
  const field = useId();
  const [reason, setReason] = useState("");
  useUnsaved(reason.trim() !== "");
  const save = (event: FormEvent) => { event.preventDefault(); onClose(reason); };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    leave(onCancel);
  };
  return (
    <form onSubmit={save} onKeyDown={escape}>
      <label className="f" htmlFor={field}>{say("Dlaczego to jest w porządku?", "Why is this fine?")}</label>
      <input id={field} required maxLength={500} pattern=".*\S.*" autoFocus autoComplete="off" value={reason} onChange={({ target }) => setReason(target.value)} />
      <div className="row"><button type="submit" className="main" disabled={busy}>{say("Zamknij uwagę", "Close the finding")}</button><button type="button" onClick={onCancel}>{say("Anuluj", "Cancel")}</button></div>
    </form>
  );
}

function Values({ finding, large }: { finding: Finding; large: boolean }) {
  const say = useSay();
  const format = formats(useLanguage());
  const parts: Record<keyof Sums, string> = { net: say("Netto", "Net"), vat: "VAT", gross: say("Brutto", "Gross") };
  const list = (pairs: [label: string, value: ReactNode][], key?: string) => <dl key={key} className={large ? "versus" : undefined}>{pairs.map(([label, value], at) => <div key={`${label} ${at}`}><dt>{label}</dt><dd className="num">{value}</dd></div>)}</dl>;
  switch (finding.kind) {
    case "duplicate":
      return (
        <>
          <p>{say("Ta sama faktura jest w biurze więcej niż raz. Odrzuć zbędną.", "The same invoice is in the office more than once. Reject the spare one.")}</p>
          {list(finding.copies.map(({ source, gross, currency }) => [sourceName(say)[source], format.money(gross, currency)]))}
        </>
      );
    case "sums":
      return finding.parts.map((one) => {
        const { part, stated, counted, line } = one;
        return list([
          [line ? `${parts[part]} ${say("w pozycji", "of line")} ${line.at}` : `${parts[part]} ${say("na fakturze", "on the invoice")}`, format.money(stated)],
          [countedFrom(say, one), format.money(counted)],
        ], `${part} ${line?.at}`);
      });
    case "tax_id":
      return (
        <>
          <p>{say("Cyfra kontrolna się nie zgadza. Poproś o poprawioną fakturę.", "The check digit is wrong. Ask for a corrected invoice.")}</p>
          {list([[finding.side === "seller" ? say("NIP sprzedawcy", "Seller's tax no.") : say("NIP nabywcy", "Buyer's tax no."), finding.taxId]])}
        </>
      );
    case "missing": {
      const [last] = finding.earlier;
      return (
        <>
          <p>{say("Przychodziła co miesiąc, a nie ma tej za", "It came every month, but there is none for")} {format.month(finding.month)}.</p>
          {last && list([[`${say("Ostatnia", "The last one")}, ${last.number}, ${format.day(last.issuedOn)}`, format.money(last.gross, last.currency)], ...(large ? [[format.month(finding.month), say("brak", "none")] as [string, string]] : [])])}
        </>
      );
    }
    case "unpaid":
      return list([[say("Termin minął", "Was due"), format.day(finding.dueOn)], [say("Do zapłaty", "To pay"), format.money(finding.gross)]]);
    default:
      return <p>{say("Sprawdź to na fakturze, zanim zdecydujesz.", "Check this on the invoice before you decide.")}</p>;
  }
}
