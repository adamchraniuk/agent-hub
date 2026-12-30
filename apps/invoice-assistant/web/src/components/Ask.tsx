import { useSay } from "language/react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { InvoicesCard, View } from "../../../shared/types";
import { type Card, chat } from "./chat";
import type { Open } from "./FindingCard";

const MAX_LINKS = 8;
const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*]+\*\*)/).map((part, at) => (/^\*\*.+\*\*$/.test(part) ? <strong key={at}>{part.slice(2, -2)}</strong> : part));

interface Exchange {
  question: string;
  text: string;
  card: InvoicesCard | null;
  problem: string;
}

/** The field to ask the agent, for the screen without the hub. It shows the last answer. */
export function Ask({ onOpen, onView }: { onOpen: Open; onView: (view: View, report: boolean) => void }) {
  const say = useSay();
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [last, setLast] = useState<Exchange | null>(null);
  const [shown, setShown] = useState(true);
  /** Goes with the next message, also after an answer without a card. */
  const card = useRef<Card | null>(null);
  const gone = useRef<AbortController | null>(null);
  useEffect(() => () => gone.current?.abort(), []);

  async function send(event: FormEvent) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || status) return;
    const own = (gone.current = new AbortController());
    setDraft("");
    setShown(true);
    setLast({ question, text: "", card: null, problem: "" });
    setStatus(say("Wysyłam pytanie…", "Sending the question…"));
    const answer = await chat(question, card.current, own.signal, setStatus);
    if (own.signal.aborted) return;
    setStatus("");
    setLast({ question, ...answer });
    if (answer.problem) return setDraft(question);
    const shown = answer.message ?? answer.report ?? answer.card;
    if (!shown) return;
    card.current = shown;
    onView(shown.view, !!answer.report);
  }

  const { basis = [], rows = [] } = last?.card ?? {};
  const links = basis.length ? basis.map(({ invoice, number }) => ({ invoice, name: number })) : rows.flatMap(({ invoice, title, tag }) => (invoice ? [{ invoice, name: tag ? `${tag}: ${title}` : title }] : []));
  return (
    <section className="ask" aria-label={say("Zapytaj agenta", "Ask the agent")}>
      {last && shown && (
        <div className="exchange">
          <div className="title"><b>{last.question}</b><button type="button" className="small" onClick={() => setShown(false)}>{say("Zwiń", "Hide")}</button></div>
          <div role="status">
            {status && <p className="quiet">{status}</p>}
            {last.text.split("\n").filter(Boolean).map((line, at) => <p key={at} className={line.startsWith("- ") ? "item" : undefined}>{inline(line.replace(/^- /, ""))}</p>)}
          </div>
          {last.problem && <p role="alert" className="problem">{last.problem}</p>}
          {links.length > 0 && (
            <p className="links">{say("Otwórz fakturę", "Open an invoice")}: {links.slice(0, MAX_LINKS).map(({ invoice, name }) => <button key={`${invoice} ${name}`} type="button" className="small" lang="pl" onClick={() => onOpen(invoice)}>{name}</button>)}</p>
          )}
        </div>
      )}
      <form onSubmit={send}>
        <input aria-label={say("Pytanie", "Question")} maxLength={4000} value={draft} onChange={({ target }) => setDraft(target.value)} placeholder={say("Zapytaj, np. czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?", "Ask, e.g. what is missing for Kwarcowa Piekarnia last month?")} />
        {last && !shown && <button type="button" onClick={() => setShown(true)}>{say("Pokaż odpowiedź", "Show the answer")}</button>}
        <button className="primary" disabled={!draft.trim() || !!status}>{say("Zapytaj", "Ask")}</button>
      </form>
    </section>
  );
}
