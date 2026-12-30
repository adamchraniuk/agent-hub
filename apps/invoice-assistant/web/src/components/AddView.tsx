import { useSay } from "language/react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { type Company, type Import, type Imported, type ImportState, type Joined, MAX_FILE_BYTES } from "../../../shared/types";
import { useActs } from "./acts";
import { ask } from "./api";
import { CompanyForm } from "./CompanyForm";
import type { useImports } from "./useImports";
import { importStateName, numberName, sourceName } from "./words";

type Fetched = "ksef" | "northdesk";

const stopped = (state: ImportState) => state === "failed" || state === "held";
export const waitsForPerson = ({ state }: Import) => state === "no_company";
const TONES: Record<ImportState, string> = { waiting: "tag", reading: "tag", done: "tag ok", failed: "tag bad", held: "tag warn", no_company: "tag warn" };

/** Sent at the same time. */
const AT_ONCE = 4;

/** Files on their way. It lives above the tabs, so that a look at the list does not lose what was refused. */
export function useSending(again: () => void) {
  const say = useSay();
  const [sending, setSending] = useState(0);
  const [said, setSaid] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const start = () => { setSaid(""); setProblems([]); };
  const refused = (text: string) => setProblems((before) => [...before, text]);
  async function addFiles(files: File[]) {
    if (!files.length) return;
    start();
    setSending((left) => left + files.length);
    let known = 0;
    const waiting = [...files];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let file = waiting.shift(); file; file = waiting.shift()) {
        try {
          if (file.size > MAX_FILE_BYTES) throw new Error(say("Plik jest za duży. Limit to 8 MB.", "The file is too large. The limit is 8 MB."));
          const { fresh } = await ask<Imported>(`imports/file?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } });
          if (!fresh) known++;
        } catch (failure) {
          refused(`${file.name}: ${(failure as Error).message}`);
        }
        setSending((left) => left - 1);
        again();
      }
    }));
    if (known) setSaid(`${say("Pliki, które dodano już wcześniej", "Files that were added before")}: ${known}.`);
  }
  return { sending, said, problems, start, refused, setSaid, addFiles };
}

interface Props extends ReturnType<typeof useImports> {
  files: ReturnType<typeof useSending>;
  companies: Company[];
  /** The import that waits for its Company in this view. */
  asked: string | null;
  onAsk: (id: string | null) => void;
}

export function AddView({ files, imports, sources, error, again, loaded, companies, asked, onAsk }: Props) {
  const say = useSay();
  const acts = useActs();
  const chooser = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState<Fetched>();
  const [over, setOver] = useState(false);
  const { sending, said, problems, start, refused, setSaid, addFiles } = files;
  const nameOf = new Map(companies.map(({ id, name }) => [id, name]));

  useEffect(() => { again(); }, [again]);
  const joining = imports.find(({ id }) => id === asked);
  const waits = !!joining?.sides;
  useEffect(() => { if (waits) heading.current?.focus(); }, [asked, waits]);

  async function fetchFrom(source: Fetched) {
    start();
    setAsking(source);
    try {
      const { imports, fresh } = await ask<Imported>(`imports/${source}`, { method: "POST" });
      const { added, nothing } = {
        ksef: { added: say("Nowe faktury z KSeF (symulacja)", "New invoices from KSeF (simulated)"), nothing: say("W KSeF (symulacja) nie ma nic nowego.", "There is nothing new in KSeF (simulated).") },
        northdesk: { added: say("Nowe faktury z Northdesk", "New invoices from Northdesk"), nothing: say("W Northdesk nie ma nowych przyjętych zamówień.", "There are no newly accepted orders in Northdesk.") },
      }[source];
      setSaid(fresh ? `${added}: ${fresh}.` : imports.some(({ state }) => state !== "done") ? say("Nieudane importy ruszyły ponownie.", "The failed imports started again.") : nothing);
    } catch (failure) {
      refused((failure as Error).message);
    } finally {
      setAsking(undefined);
      again();
    }
  }
  async function change(path: string, method: string) {
    start();
    await ask<Import>(path, { method }).catch((failure: Error) => refused(failure.message));
    again();
  }
  function joined({ company, isNew, imports }: Joined) {
    const added = imports.flatMap(({ state, invoices }) => (state === "done" ? invoices : []));
    const failed = imports.filter(({ state }) => state === "failed").length;
    const text = [
      `${isNew ? say("Dodano firmę", "Company added") : say("Firma w biurze", "Company of the office")}: ${company.name}.`,
      `${say("Faktury, które weszły", "Invoices that came in")}: ${added.length}.`,
      failed > 0 && `${say("Nieudane, powód jest w historii", "Failed, with the reason in the history")}: ${failed}.`,
    ].filter(Boolean).join(" ");
    again();
    acts.refresh();
    const own = imports.find(({ id }) => id === asked)?.invoices[0];
    if (!own) {
      setSaid(text);
      return onAsk(null);
    }
    acts.open(own.id);
    acts.tell({ text });
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    if (!sending) void addFiles([...event.dataTransfer.files]);
  }

  if (asked && joining?.sides) return (
    <section className="step" aria-label={say("Wybór firmy", "Choice of a company")}>
      <div className="pad">
        <button type="button" className="txt back" onClick={() => onAsk(null)}>{say("Wróć do dodawania", "Back to adding")}</button>
        <div><h2 ref={heading} tabIndex={-1}>{say("Której firmy jest ta faktura?", "Whose invoice is this?")}</h2><p>{say("Żadna ze stron nie jest firmą z Twojego biura. Wskaż tę, której księgi prowadzisz.", "Neither side is a company of your office. Choose the one whose books you keep.")}</p><p className="q">{joining.name}{joining.sides.number && <> · {joining.sides.number}</>}</p></div>
        <CompanyForm key={asked} id={asked} sides={joining.sides} companies={companies} onJoined={joined} />
      </div>
    </section>
  );

  const undecided = imports.filter(waitsForPerson).length;
  return (
    <section className="step wide" aria-label={say("Dodaj faktury", "Add invoices")}>
      <div className="pad">
        <div><h2>{say("Dodaj faktury", "Add invoices")}</h2><p className="q">{say("E-faktury FA(3) do 1 MB oraz PDF, JPEG, PNG i WebP do 8 MB. PDF i zdjęcia czyta model, a Ty sprawdzasz wartości przed zatwierdzeniem.", "FA(3) e-invoices up to 1 MB, and PDF, JPEG, PNG and WebP up to 8 MB. A model reads PDFs and pictures, and you check the values before approval.")}</p></div>
        <div className={over ? "dropz over" : "dropz"} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
          <p>{say("Upuść pliki tutaj", "Drop files here")}</p>
          <button type="button" className="main" disabled={sending > 0} onClick={() => chooser.current?.click()}>{sending > 0 ? `${say("Wysyłam", "Sending")}: ${sending}` : say("Wybierz pliki", "Choose files")}</button>
          <input ref={chooser} type="file" hidden multiple accept=".xml,application/xml,text/xml,.pdf,application/pdf,image/jpeg,image/png,image/webp" data-testid="files" onChange={({ target }) => { void addFiles([...(target.files ?? [])]); target.value = ""; }} />
        </div>
        <section aria-label={say("Pobierz", "Fetch")}>
          <h3>{say("Pobierz", "Fetch")}</h3>
          <div className="row">
            <button type="button" disabled={!!asking} onClick={() => fetchFrom("ksef")}>{asking === "ksef" ? say("Pobieram…", "Fetching…") : say("Z symulacji KSeF", "From the simulated KSeF")}</button>
            {sources.includes("northdesk") && <button type="button" disabled={!!asking} onClick={() => fetchFrom("northdesk")}>{asking === "northdesk" ? say("Pobieram…", "Fetching…") : say("Z Northdesk", "From Northdesk")}</button>}
          </div>
          <p className="q">{say("Aplikacja nie łączy się z prawdziwym KSeF. Dostaniesz przygotowane, zmyślone e-faktury FA(3).", "The app does not connect to the real KSeF. You get prepared, made-up FA(3) e-invoices.")}{sources.includes("northdesk") && ` ${say("Z Northdesk przychodzą faktury ze 150 ostatnio przyjętych zamówień, bez paragonów. Widzi je tylko administrator.", "From Northdesk come invoices of the 150 orders accepted last, without receipts. Only an admin sees them.")}`}</p>
        </section>
        <p role="status" className="said">{said}</p>
        {asked && loaded && !joining && <p role="alert" className="error">{say("Tego importu już nie ma: usunięto go albo przywrócono dane.", "This import is no longer there: it was removed, or the data was restored.")}</p>}
        {(problems.length > 0 || error) && <ul role="alert" className="problems">{[...problems, ...(error ? [error] : [])].map((text, at) => <li key={at}>{text}</li>)}</ul>}
        {imports.length > 0 && (
          <section>
            <h3>{say("Historia importów", "History of imports")}{undecided > 0 && `. ${say("Do decyzji", "To decide")}: ${undecided}`}</h3>
            <ul className="got" aria-label={say("Historia importów", "History of imports")}>
              {imports.map(({ id, source, name, state, error: reason, known, invoices, sides }) => (
                <li key={id} id={`import-${id}`} aria-current={id === asked || undefined}>
                  <span className="what"><b>{name}</b><small>{sourceName(say)[source]}{sides && <> · <span lang="pl">{sides.seller.name || "?"} → {sides.buyer.name || "?"}</span></>}</small>{reason && <small className={state === "failed" ? "error" : undefined}>{reason}</small>}</span>
                  <span className={TONES[state]}>{state === "done" && known ? say("Już w biurze", "Already here") : importStateName(say)[state]}</span>
                  {(invoices.length > 0 || stopped(state) || sides) && (
                    <span className="row">
                      {invoices.map((one) => <button key={one.id} type="button" className="s" onClick={() => acts.open(one.id)}>{numberName(say, one)}{invoices.length > 1 && <> · <span lang="pl">{nameOf.get(one.companyId)}</span></>}</button>)}
                      {stopped(state) && <button type="button" className="s" aria-label={`${say("Spróbuj ponownie", "Try again")}: ${name}`} onClick={() => change(`imports/${id}/retry`, "POST")}>{say("Spróbuj ponownie", "Try again")}</button>}
                      {sides && <button type="button" className="s main" aria-label={`${say("Wybierz firmę", "Choose a company")}: ${name}`} onClick={() => onAsk(id)}>{say("Wybierz firmę", "Choose a company")}</button>}
                      {(stopped(state) || sides) && <button type="button" className="s" aria-label={`${say("Usuń", "Remove")}: ${name}`} onClick={() => change(`imports/${id}`, "DELETE")}>{say("Usuń", "Remove")}</button>}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
