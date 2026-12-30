import { useSay } from "language/react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { type Company, type Import, type Imported, type ImportState, type Joined, MAX_FILE_BYTES } from "../../../shared/types";
import { ask } from "./api";
import { CompanyForm } from "./CompanyForm";
import type { useImports } from "./useImports";
import { importStateName, numberName, sourceName } from "./words";

type Fetched = "ksef" | "northdesk";

const stopped = (state: ImportState) => state === "failed" || state === "held";
const waitsForPerson = ({ state }: Import) => state === "no_company";

/** Sent at the same time. */
const AT_ONCE = 4;

interface Props extends ReturnType<typeof useImports> {
  companies: Company[];
  /** The import at which the address opens the dialog. */
  asked: string | null;
  onOpen: (invoice: string) => void;
  onJoined: (said: string, invoice?: string) => void;
  onClosed: () => void;
}

export function ImportDialog({ imports, sources, working, error, again, loaded, companies, asked, onOpen, onJoined, onClosed }: Props) {
  const say = useSay();
  const dialog = useRef<HTMLDialogElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<Fetched>();
  const [sending, setSending] = useState(0);
  const [over, setOver] = useState(false);
  const [said, setSaid] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const nameOf = new Map(companies.map(({ id, name }) => [id, name]));

  const [choosing, setChoosing] = useState<string | null>(null);
  const [sought, setSought] = useState<string | null>(null);

  useEffect(() => {
    if (!asked) return;
    start();
    again();
    setChoosing(asked);
    setSought(asked);
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [asked]);
  const isThere = imports.some(({ id }) => id === sought);
  useEffect(() => { if (sought && isThere) document.getElementById(`import-${sought}`)?.scrollIntoView({ block: "nearest" }); }, [sought, isThere]);

  const start = () => { setSaid(""); setProblems([]); };
  const refused = (text: string) => setProblems((before) => [...before, text]);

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

  async function change(path: string, method: string) {
    start();
    await ask<Import>(path, { method }).catch((failure: Error) => refused(failure.message));
    again();
  }

  function joined({ company, isNew, imports }: Joined) {
    const added = imports.flatMap(({ state, invoices }) => (state === "done" ? invoices : []));
    const failed = imports.filter(({ state }) => state === "failed").length;
    const said = [
      `${isNew ? say("Dodano firmę", "Company added") : say("Firma w biurze", "Company of the office")}: ${company.name}.`,
      `${say("Faktury, które weszły", "Invoices that came in")}: ${added.length}.`,
      failed > 0 && `${say("Nieudane, powód jest w imporcie", "Failed, with the reason in the import")}: ${failed}.`,
    ].filter(Boolean).join(" ");
    setChoosing(null);
    again();
    const own = imports.find(({ id }) => id === choosing)?.invoices[0];
    if (!own) return setSaid(said);
    dialog.current?.close();
    onJoined(said, own.id);
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setOver(false);
    if (!sending) void addFiles([...event.dataTransfer.files]);
  }

  const busy = working + sending;
  const undecided = imports.filter(waitsForPerson).length;
  return (
    <>
      <button type="button" className="primary" onClick={() => { start(); again(); dialog.current?.showModal(); }}>
        {say("Importuj", "Import")}{busy > 0 && <> ({say("w toku", "at work")}: {busy})</>}{!busy && undecided > 0 && <> ({say("do decyzji", "to decide")}: {undecided})</>}
      </button>
      <dialog ref={dialog} className="import" aria-labelledby="import-title" onClose={() => { setSought(null); setChoosing(null); onClosed(); }}>
        <div className="title">
          <h2 id="import-title">{say("Import faktur", "Import of invoices")}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>{say("Zamknij", "Close")}</button>
        </div>
        <div className="ways">
          {sources.includes("northdesk") && (
            <section aria-labelledby="import-northdesk">
              <h3 id="import-northdesk">Northdesk</h3>
              <p>{say("Faktury sprzedaży ze 150 ostatnio przyjętych zamówień. Paragonów tu nie ma. Widzi je tylko administrator.", "Sales invoices of the 150 orders accepted last. Receipts are left out. Only an admin sees them.")}</p>
              <button type="button" className="primary" disabled={!!asking} onClick={() => fetchFrom("northdesk")}>{asking === "northdesk" ? say("Pobieram…", "Fetching…") : say("Pobierz z Northdesk", "Fetch from Northdesk")}</button>
            </section>
          )}
          <section aria-labelledby="import-ksef">
            <h3 id="import-ksef">{say("KSeF (symulacja)", "KSeF (simulated)")}</h3>
            <p>{say("Aplikacja nie łączy się z prawdziwym KSeF. Dostaniesz przygotowane, zmyślone e-faktury FA(3).", "The app does not connect to the real KSeF. You get prepared, made-up FA(3) e-invoices.")}</p>
            <button type="button" className="primary" disabled={!!asking} onClick={() => fetchFrom("ksef")}>{asking === "ksef" ? say("Pobieram…", "Fetching…") : say("Pobierz z symulacji KSeF", "Fetch from the simulated KSeF")}</button>
          </section>
          <section aria-labelledby="import-files" className={over ? "drop over" : "drop"} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <h3 id="import-files">{say("Pliki: XML, PDF, zdjęcia", "Files: XML, PDF, pictures")}</h3>
            <p>{say("E-faktury FA(3) do 1 MB oraz PDF, JPEG, PNG i WebP do 8 MB. PDF i zdjęcia czyta model, a Ty sprawdzasz wartości przed zatwierdzeniem. Wybierz jeden lub wiele plików albo upuść je tutaj.", "FA(3) e-invoices up to 1 MB, and PDF, JPEG, PNG and WebP up to 8 MB. A model reads PDFs and pictures, and you check the values before approval. Choose one or many files, or drop them here.")}</p>
            <button type="button" disabled={sending > 0} onClick={() => chooser.current?.click()}>{sending > 0 ? `${say("Wysyłam", "Sending")}: ${sending}` : say("Wybierz pliki", "Choose files")}</button>
            <input ref={chooser} type="file" hidden multiple accept=".xml,application/xml,text/xml,.pdf,application/pdf,image/jpeg,image/png,image/webp" data-testid="files" onChange={({ target }) => { void addFiles([...(target.files ?? [])]); target.value = ""; }} />
          </section>
        </div>
        <p role="status" className="said">{said}</p>
        {sought && loaded && !isThere && <p role="alert" className="problem">{say("Tego importu już nie ma: usunięto go albo przywrócono dane.", "This import is no longer there: it was removed, or the data was restored.")}</p>}
        {(problems.length > 0 || error) && <ul role="alert" className="problem">{[...problems, ...(error ? [error] : [])].map((text, at) => <li key={at}>{text}</li>)}</ul>}
        {imports.length > 0 && <h3>{say("Historia importów", "History of imports")}</h3>}
        <ul className="imports" aria-label={say("Historia importów", "History of imports")}>
          {imports.map(({ id, source, name, state, error: reason, known, invoices, sides }) => (
            <li key={id} id={`import-${id}`}>
              <span className="what"><b>{name}</b><small>{sourceName(say)[source]}</small></span>
              <span className={`flag ${state}`}>{state === "done" && known ? say("Już w biurze", "Already here") : importStateName(say)[state]}</span>
              {reason && <p className={state}>{reason}</p>}
              {(invoices.length > 0 || stopped(state) || sides) && (
                <span className="actions">
                  {invoices.map((one) => (
                    <button key={one.id} type="button" onClick={() => { dialog.current?.close(); onOpen(one.id); }}>
                      {numberName(say, one)}{invoices.length > 1 && <> · <span lang="pl">{nameOf.get(one.companyId)}</span></>}
                    </button>
                  ))}
                  {stopped(state) && <button type="button" aria-label={`${say("Spróbuj ponownie", "Try again")}: ${name}`} onClick={() => change(`imports/${id}/retry`, "POST")}>{say("Spróbuj ponownie", "Try again")}</button>}
                  {sides && <button type="button" className={choosing === id ? undefined : "primary"} aria-expanded={choosing === id} aria-label={`${say("Wybierz firmę", "Choose a company")}: ${name}`} onClick={() => setChoosing(choosing === id ? null : id)}>{choosing === id ? say("Zwiń", "Hide") : say("Wybierz firmę", "Choose a company")}</button>}
                  {(stopped(state) || sides) && <button type="button" aria-label={`${say("Usuń", "Remove")}: ${name}`} onClick={() => change(`imports/${id}`, "DELETE")}>{say("Usuń", "Remove")}</button>}
                </span>
              )}
              {sides && choosing === id && <CompanyForm id={id} sides={sides} companies={companies} onJoined={joined} />}
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
