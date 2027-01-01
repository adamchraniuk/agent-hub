import { inSpoken, localeOf, say, spoken } from "language";
import type { CompanyMessageData, InvoicesView } from "@/lib/contract";
import { TrailLink } from "./TrailLink";

export const messageTitle = ({ company }: Pick<CompanyMessageData, "company">) => say(`Wiadomość do firmy ${company}`, `Message to ${company}`);
const timeOf = (at: string) => new Date(at).toLocaleString(localeOf(spoken()), { dateStyle: "medium", timeStyle: "short" });

interface Props {
  data: CompanyMessageData;
  /** In the chat, where the message opens in the window. A saved version has no links. */
  chat?: { onShow: (view: InvoicesView) => void };
}

/** One state of a message. The one in the window may be newer. */
export function CompanyMessageCard({ data, chat }: Props) {
  const { to, language, subject, body, about, edited, sentAt, view } = data;
  const { company, month } = view;
  const list = (
    <ul className="lines">{about.map(({ said, invoice }, at) => {
      const { title, tag, detail, amount } = inSpoken(said);
      return <li key={at}><span><span className="tag later">{tag}</span>{chat && invoice ? <button type="button" className="txt" onClick={() => chat.onShow({ company, month, invoice })}>{title}</button> : <strong>{title}</strong>}<small>{detail}</small>{invoice && <TrailLink className="to-trail" kind="invoice" id={invoice} of={title} />}</span><span className="money">{amount}</span></li>;
    })}</ul>
  );
  const matters = `${say("Czego dotyczy", "What it is about")}: ${about.length}`;
  return (
    <section className={`card company-message ${sentAt ? "good" : "warn"}`} aria-label={messageTitle(data)}>
      <header><span className="card-title">{messageTitle(data)}</span><span className="card-label">{sentAt ? say("Wysłana (symulacja)", "Sent (simulated)") : edited ? say("Szkic, poprawiony", "Draft, edited") : say("Szkic agenta", "Draft of the agent")}</span></header>
      <div className="letter">
        <small>{say("Do", "To")}: {to}</small>
        <strong lang={language}>{subject}</strong>
        <p className="written" lang={language}>{body}</p>
      </div>
      {chat ? <details><summary>{matters}</summary>{list}</details> : <section aria-label={matters}><h3>{matters}</h3>{list}</section>}
      <p className="quiet">{sentAt ? `${say("Wysłana", "Sent")} ${timeOf(sentAt)}. ${say("To była symulacja: nic nie opuściło tego komputera.", "It was a simulation: nothing left this computer.")}` : chat ? say("To szkic z chwili odpowiedzi, a obecny stan jest w oknie. Wysyłasz Ty, w oknie, a wysyłka jest symulowana.", "This is the message at the time of the answer, and the window has it as it is now. You send it, in the window, and the sending is simulated.") : say("W tej wersji jeszcze nie wysłana.", "Not sent yet in this version.")}</p>
      {chat && <div className="actions"><button type="button" className="main" onClick={() => chat.onShow(view)}>{sentAt ? say("Otwórz wiadomość", "Open the message") : say("Popraw albo wyślij", "Edit or send")}</button></div>}
    </section>
  );
}
