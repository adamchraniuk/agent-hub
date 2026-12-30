import { useLanguage, useSay } from "language/react";
import type { Company, MessageList } from "../../../shared/types";
import { MessageFlag } from "./MessageFlag";
import { formats } from "./words";

/** The way back to a message after its answer in the chat is gone. */
export function Messages({ messages, companies, onOpen }: MessageList & { companies: Company[]; onOpen: (id: string) => void }) {
  const say = useSay();
  const format = formats(useLanguage());
  if (!messages.length) return null;
  return (
    <section className="messages" aria-label={say("Wiadomości do firm", "Messages to companies")}>
      <h2>{say("Wiadomości do firm", "Messages to companies")}</h2>
      <ul>{messages.map(({ id, companyId, month, subject, ...state }) => (
        <li key={id}>
          <span className="what"><button type="button" className="link" onClick={() => onOpen(id)}>{subject}</button><small><span lang="pl">{companies.find((one) => one.id === companyId)?.name}</span>{month && ` · ${format.month(month)}`}</small></span>
          <MessageFlag {...state} />
        </li>
      ))}</ul>
    </section>
  );
}
