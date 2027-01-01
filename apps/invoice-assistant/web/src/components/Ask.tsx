import { useSay } from "language/react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { FINDING_KINDS, type FindingKind, type InvoicesCard, type View } from "../../../shared/types";
import { type Card, chat } from "./chat";
import type { Open } from "./acts";
import { findingTitle } from "./words";

const MAX_LINKS = 8;
const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*]+\*\*)/).map((part, at) => (/^\*\*.+\*\*$/.test(part) ? <strong key={at}>{part.slice(2, -2)}</strong> : part));

interface Exchange {
  question: string;
  text: string;
  card: InvoicesCard | null;
  problem: string;
}

interface Props {
  /** A question from a button on the screen. A new object asks again. */
  wanted: { text: string } | null;
  onOpen: Open;
  onView: (view: View, report: boolean) => void;
  /** The agent has answered or could not. `busy`: a question from a button still waits. */
  onAnswer: (busy: boolean) => void;
}

/** The field to ask the agent, for the screen without the hub. It shows the last answer. */
export function Ask({ wanted, onOpen, onView, onAnswer }: Props) {
  const say = useSay();
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [last, setLast] = useState<Exchange | null>(null);
  const [shown, setShown] = useState(true);
  /** Goes with the next message, also after an answer without a card. */
  const card = useRef<Card | null>(null);
  const gone = useRef<AbortController | null>(null);
  const waiting = useRef<string[]>([]);
  useEffect(() => () => gone.current?.abort(), []);

  const send = (event: FormEvent) => { event.preventDefault(); void put(draft, true); };
  const latest = useRef(put);
  latest.current = put;
  useEffect(() => { if (wanted) void latest.current(wanted.text, false); }, [wanted]);

  useEffect(() => { if (!status && waiting.current.length) void latest.current(waiting.current.shift()!, false); }, [status]);

  async function put(text: string, isTyped: boolean) {
    const question = text.trim();
    if (status && !isTyped) waiting.current.push(text);
    if (!question || status) return;
    const own = (gone.current = new AbortController());
    if (isTyped) setDraft("");
    setShown(true);
    setLast({ question, text: "", card: null, problem: "" });
    setStatus(say("Wysyłam pytanie…", "Sending the question…"));
    const answer = await chat(question, card.current, own.signal, setStatus);
    if (own.signal.aborted) return;
    setStatus("");
    setLast({ question, ...answer });
    onAnswer(waiting.current.length > 0);
    if (answer.problem) return isTyped ? setDraft(question) : undefined;
    const shown = answer.message ?? answer.report ?? answer.card;
    if (!shown) return;
    card.current = shown;
    // The person who pressed a button goes on with the matter in which it is.
    if (isTyped) onView(shown.view, !!answer.report);
  }

  const { basis = [], rows = [] } = last?.card ?? {};
  const links: { invoice: string; name: string; kind?: FindingKind }[] = basis.length ? basis.map(({ invoice, number }) => ({ invoice, name: number }))
    : rows.flatMap(({ invoice, title, tag }) => (invoice ? [{ invoice, name: tag ? `${tag}: ${title}` : title, kind: FINDING_KINDS.find((one) => findingTitle(say, one) === tag) }] : []));
  return (
    <section className="ask" aria-label={say("Zapytaj agenta", "Ask the agent")}>
      {last && shown && (
        <div className="exchange">
          <div className="row"><b>{last.question}</b><button type="button" className="s" onClick={() => setShown(false)}>{say("Zwiń", "Hide")}</button></div>
          <div role="status">
            {status && <p className="q">{status}</p>}
            {last.text.split("\n").filter(Boolean).map((line, at) => <p key={at} className={line.startsWith("- ") ? "item" : undefined}>{inline(line.replace(/^- /, ""))}</p>)}
          </div>
          {last.problem && <p role="alert" className="error">{last.problem}</p>}
          {links.length > 0 && (
            <p className="links">{say("Otwórz fakturę", "Open an invoice")}: {links.slice(0, MAX_LINKS).map(({ invoice, name, kind }) => <button key={`${invoice} ${name}`} type="button" className="s" lang="pl" onClick={() => onOpen(invoice, kind)}>{name}</button>)}</p>
          )}
        </div>
      )}
      <form onSubmit={send}>
        <input aria-label={say("Pytanie", "Question")} maxLength={4000} value={draft} onChange={({ target }) => setDraft(target.value)} placeholder={say("Zapytaj, np. czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?", "Ask, e.g. what is missing for Kwarcowa Piekarnia last month?")} />
        {last && !shown && <button type="button" onClick={() => setShown(true)}>{say("Pokaż odpowiedź", "Show the answer")}</button>}
        <button className="main" disabled={!draft.trim() || !!status}>{say("Zapytaj", "Ask")}</button>
      </form>
    </section>
  );
}
