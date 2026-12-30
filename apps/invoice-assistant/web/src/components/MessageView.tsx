import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type Made, MAX_BODY, MAX_SUBJECT, type OpenMessage } from "../../../shared/types";
import { send } from "./api";
import type { Open } from "./FindingCard";
import { MessageFlag } from "./MessageFlag";
import { useAction } from "./useAction";
import { useAnswer } from "./useAnswer";

interface Typed {
  subject: string;
  body: string;
  /** Of the message in which the person began to write. */
  revision: number;
}
/** Stays when the person looks at something else on this page. */
const unsaved = new Map<string, Typed>();

interface Props {
  id: string;
  version: number;
  /** Opened without a click here, so the focus stays where it is. */
  quiet: boolean;
  onOpen: Open;
  onChanged: (said: string) => void;
  /** Null without the hub: only the hub has Artifacts. */
  onKeep: ((made: Pick<Made, "kind" | "key">) => void) | null;
  onClose: () => void;
}

/** A message to a Company: a person edits the draft and sends it. */
export function MessageView({ id, version, quiet, onOpen, onChanged, onKeep, onClose }: Props) {
  const say = useSay();
  const language = useLanguage();
  const { body: answer, error, waiting, again } = useAnswer<OpenMessage>(`messages/${id}`, version);
  const [done, setDone] = useState<OpenMessage | null>(null);
  const [typed, setTyped] = useState(unsaved.get(id) ?? null);
  const { busy, error: refusal, run } = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = done && (!answer || done.revision > answer.revision) ? done : answer;
  const shown = message?.key;
  useEffect(() => { if (shown && !quiet) heading.current?.focus(); }, [shown, quiet]);

  const write = (next: Typed | null) => {
    if (next) unsaved.set(id, next);
    else unsaved.delete(id);
    setTyped(next);
  };
  const content = message?.content;
  const isSent = !!content?.sentAt;
  const isDirty = !!content && !isSent && !!typed && (typed.subject !== content.subject || typed.body !== content.body);
  const isStale = isDirty && typed!.revision !== message!.revision;
  const { subject, body } = isDirty ? typed! : (content ?? { subject: "", body: "" });
  const type = (change: Partial<Typed>) => write({ subject, body, revision: isDirty ? typed!.revision : message!.revision, ...change });

  const change = (what: "edit" | "send", sent: object, said: string) => run(async () => {
    try {
      const next = await send<OpenMessage>(`messages/${id}/${what}`, sent);
      setDone(next);
      write(null);
      onChanged(said);
      onKeep?.(next);
      dialog.current?.close();
      heading.current?.focus();
    } catch (failure) {
      again();
      throw failure;
    } finally {
      dialog.current?.close();
    }
  });
  function save(event: FormEvent) {
    event.preventDefault();
    if (isDirty) void change("edit", typed!, say("Zmiany są zapisane. Wiadomość czeka na wysłanie.", "The changes are saved. The message waits to be sent."));
  }

  return (
    <section className="pane list report message" aria-label={say("Wiadomość do firmy", "Message to a company")} aria-busy={waiting || busy}>
      <div className="report-tools"><button type="button" onClick={onClose}>{say("Wróć do listy", "Back to the list")}</button></div>
      {error && <p role="alert" className="problem">{error} <button type="button" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
      {!content && !error && <p className="quiet">{say("Wczytuję wiadomość…", "Loading the message…")}</p>}
      {content && (
        <>
          <div className="message-title">
            <h2 ref={heading} tabIndex={-1}>{say("Wiadomość do firmy", "Message to")} <span lang="pl">{content.company}</span></h2>
            <MessageFlag {...content} />
          </div>
          <p className={isSent ? "simulated sent" : "simulated"}>
            {isSent
              ? <><b>{say("Wysłana (symulacja)", "Sent (simulated)")} {new Date(content.sentAt!).toLocaleString(localeOf(language), { dateStyle: "medium", timeStyle: "short" })}.</b> {say("Nic nie opuściło tego komputera. Wysłanej wiadomości nie można już zmienić.", "Nothing left this computer. A sent message cannot be changed any more.")}</>
              : <><b>{say("Wysyłka jest symulowana.", "The sending is simulated.")}</b> {say("Nic nie opuści tego komputera, a adres jest zmyślony.", "Nothing will leave this computer, and the address is made up.")}</>}
          </p>
          {isStale && <p role="alert" className="problem">{say("Ta wiadomość zmieniła się w międzyczasie, a Ty masz niezapisane zmiany.", "This message has changed in the meantime, and you have unsaved changes.")} <button type="button" onClick={() => write(null)}>{say("Porzuć moje i wczytaj nową", "Drop mine and load the new one")}</button></p>}
          {isSent ? (
            <article className="letter" lang={content.language}>
              <p className="to"><small lang={language}>{say("Do", "To")}</small> {content.to}</p>
              <h3>{content.subject}</h3>
              <p className="text">{content.body}</p>
            </article>
          ) : (
            <form className="letter" onSubmit={save}>
              <p className="to"><small>{say("Do", "To")}</small> {content.to}</p>
              <label>{say("Temat", "Subject")}<input lang={content.language} required maxLength={MAX_SUBJECT} pattern=".*\S.*" autoComplete="off" value={subject} onChange={({ target }) => type({ subject: target.value })} /></label>
              <label>{say("Treść", "Text")}<textarea lang={content.language} required maxLength={MAX_BODY} rows={14} value={body} onChange={({ target }) => type({ body: target.value })} /></label>
              {refusal && <p role="alert" className="problem">{refusal}</p>}
              <div className="buttons">
                {isDirty && <span className="quiet">{say("Zapisz zmiany, żeby wysłać.", "Save the changes to send.")}</span>}
                <button type="submit" className={isDirty ? "primary" : undefined} disabled={!isDirty || isStale || busy || !body.trim()}>{say("Zapisz zmiany", "Save the changes")}</button>
                <button type="button" className={isDirty ? undefined : "primary"} disabled={isDirty || busy || waiting} onClick={() => dialog.current?.showModal()}>{say("Wyślij (symulacja)", "Send (simulated)")}</button>
              </div>
            </form>
          )}
          <section className="attention" aria-label={say("Czego dotyczy", "What it is about")}>
            <h3>{say("Czego dotyczy", "What it is about")} <span className="count">{content.about.length}</span></h3>
            <ul className="points">{content.about.map(({ said, invoice }, at) => (
              <li key={at}>
                <span className="flag attention">{said[language].tag}</span>
                <span className="what">{invoice ? <button type="button" className="link" lang="pl" onClick={() => onOpen(invoice)}>{said[language].title}</button> : <b lang="pl">{said[language].title}</b>}<small>{said[language].detail}</small></span>
                <b className="number">{said[language].amount}</b>
              </li>
            ))}</ul>
          </section>
          <dialog ref={dialog} aria-labelledby="send-title" onCancel={(event) => busy && event.preventDefault()}>
            <h2 id="send-title">{say("Wysłać wiadomość?", "Send the message?")}</h2>
            <p>{say("Do", "To")}: <b>{content.to}</b>. {say("To tylko symulacja: nic nie opuści tego komputera. Potem wiadomości nie można już zmienić.", "This is only a simulation: nothing will leave this computer. After it the message cannot be changed.")}</p>
            <div className="buttons">
              <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{say("Anuluj", "Cancel")}</button>
              <button type="button" className="primary" disabled={busy} onClick={() => change("send", { revision: message.revision }, say("Wysłano (symulacja). Nic nie opuściło tego komputera.", "Sent (simulated). Nothing left this computer."))}>{say("Wyślij", "Send")}</button>
            </div>
          </dialog>
        </>
      )}
    </section>
  );
}
