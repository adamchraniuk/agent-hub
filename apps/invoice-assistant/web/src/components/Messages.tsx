import { useLanguage, useSay } from "language/react";
import type { ReactNode } from "react";
import type { Company, MessageList } from "../../../shared/types";
import { MessageFlag } from "./MessageFlag";
import type { Letter } from "./useLetters";
import { formats } from "./words";

interface Props extends MessageList {
  companies: Company[];
  loading: boolean;
  onOpen: (id: string) => void;
  letter: Letter;
  /** The Company and the month. */
  children: ReactNode;
}

/** The messages of the Company and the month. An agent writes the draft, and a person sends it. */
export function Messages({ messages, companies, loading, onOpen, letter, children }: Props) {
  const say = useSay();
  const format = formats(useLanguage());
  return (
    <section className="step" aria-label={say("Wiadomości do firm", "Messages to companies")}>
      <div className="pad">
        {children}
        <div><h2>{say("Wiadomości do firm", "Messages to companies")}</h2><p className="q">{say("Szkic pisze agent, a wysyłasz go Ty. Wysyłka jest symulowana.", "The agent writes the draft, and you send it. The sending is simulated.")}</p></div>
        {messages.length > 0
          ? (
            <ul className="points">{messages.map(({ id, companyId, month, subject, ...state }) => (
              <li key={id}>
                <span className="what"><button type="button" className="txt" onClick={() => onOpen(id)}>{subject}</button><small><span lang="pl">{companies.find((one) => one.id === companyId)?.name}</span>{month && ` · ${format.month(month)}`}</small></span>
                <MessageFlag {...state} />
              </li>
            ))}</ul>
          ) : !loading && <p>{say("Nie ma tu jeszcze żadnej wiadomości. Agent napisze szkic, gdy coś trzeba wyjaśnić z firmą.", "There is no message here yet. The agent writes a draft when something has to be cleared up with the company.")}</p>}
        <div className="row"><button type="button" className={messages.length ? undefined : "main"} aria-disabled={letter.state === "writing"} onClick={letter.onWrite}>{letter.state === "writing" ? say("Agent pisze szkic…", "The agent is writing a draft…") : letter.state === "draft" ? say("Otwórz szkic", "Open the draft") : say("Poproś agenta o szkic", "Ask the agent for a draft")}</button></div>
      </div>
    </section>
  );
}
