import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { type Made, MAX_BODY, MAX_SUBJECT, type OpenMessage } from "../../../shared/types";
import { send } from "./api";
import { useActs } from "./acts";
import { ConfirmDialog } from "./ConfirmDialog";
import { MessageFlag } from "./MessageFlag";
import { SaidFindings } from "./SaidFindings";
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
  /** Null without the hub: only the hub has Artifacts. */
  onKeep: ((made: Pick<Made, "kind" | "key">) => void) | null;
  /** The Company and the month, and the other messages. */
  children: ReactNode;
}

export function MessageView({ id, version, quiet, onKeep, children }: Props) {
  const say = useSay();
  const language = useLanguage();
  const acts = useActs();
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
  useUnsaved(isDirty, true);
  const isStale = isDirty && typed!.revision !== message!.revision;
  const { subject, body } = isDirty ? typed! : (content ?? { subject: "", body: "" });
  const type = (change: Partial<Typed>) => write({ subject, body, revision: isDirty ? typed!.revision : message!.revision, ...change });

  const change = (what: "edit" | "send", sent: object, said: string) => run(async () => {
    try {
      const next = await send<OpenMessage>(`messages/${id}/${what}`, sent);
      setDone(next);
      write(null);
      acts.tell({ text: said });
      acts.refresh();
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

  const copy = () => navigator.clipboard.writeText(`${subject}\n\n${body}`).then(
    () => acts.tell({ text: say("Skopiowano temat i treść.", "The subject and the text are copied.") }),
    () => acts.tell({ text: say("Przeglądarka nie pozwoliła skopiować. Zaznacz treść i skopiuj ją ręcznie.", "The browser did not allow to copy. Select the text and copy it yourself."), stays: true }),
  );

  return (
    <section className="step" aria-label={say("Wiadomość do firmy", "Message to a company")} aria-busy={waiting || busy}>
      <div className="pad">
        {children}
        {error && <p role="alert" className="error">{error} <button type="button" className="s" onClick={again}>{say("Spróbuj ponownie", "Try again")}</button></p>}
        {!content && !error && <p className="q">{say("Wczytuję wiadomość…", "Loading the message…")}</p>}
        {content && (
          <>
            <div className="head">
              <h2 ref={heading} tabIndex={-1}>{say("Wiadomość do firmy", "Message to")} <span lang="pl">{content.company}</span></h2>
              <p><MessageFlag {...content} /></p>
            </div>
            <p className="q">
              {isSent
                ? <><b>{say("Wysłana (symulacja)", "Sent (simulated)")} {new Date(content.sentAt!).toLocaleString(localeOf(language), { dateStyle: "medium", timeStyle: "short" })}.</b> {say("Nic nie opuściło tego komputera. Wysłanej wiadomości nie można już zmienić.", "Nothing left this computer. A sent message cannot be changed any more.")}</>
                : <><b>{say("Wysyłka jest symulowana.", "The sending is simulated.")}</b> {say("Nic nie opuści tego komputera, a adres jest zmyślony.", "Nothing will leave this computer, and the address is made up.")}</>}
            </p>
            {isStale && <div role="alert" className="issue"><p>{say("Ta wiadomość zmieniła się w międzyczasie, a Ty masz niezapisane zmiany.", "This message has changed in the meantime, and you have unsaved changes.")}</p><div className="row"><button type="button" onClick={() => write(null)}>{say("Porzuć moje i wczytaj nową", "Drop mine and load the new one")}</button></div></div>}
            {isSent ? (
              <article className="letter" lang={content.language}>
                <p className="to"><small lang={language}>{say("Do", "To")}</small> {content.to}</p>
                <h3>{content.subject}</h3>
                <p className="text">{content.body}</p>
                <div className="row" lang={language}><button type="button" onClick={copy}>{say("Kopiuj treść", "Copy the text")}</button></div>
              </article>
            ) : (
              <form className="letter" onSubmit={save}>
                <p className="to"><small>{say("Do", "To")}</small> {content.to}</p>
                <label className="f">{say("Temat", "Subject")}<input lang={content.language} required maxLength={MAX_SUBJECT} pattern=".*\S.*" autoComplete="off" value={subject} onChange={({ target }) => type({ subject: target.value })} /></label>
                <label className="f">{say("Treść", "Text")}<textarea lang={content.language} required maxLength={MAX_BODY} rows={14} value={body} onChange={({ target }) => type({ body: target.value })} /></label>
                {refusal && <p role="alert" className="error">{refusal}</p>}
                <div className="row">
                  <button type="submit" className={isDirty ? "main" : undefined} disabled={!isDirty || isStale || busy || !body.trim()}>{say("Zapisz zmiany", "Save the changes")}</button>
                  <button type="button" className={isDirty ? undefined : "main"} disabled={isDirty || busy || waiting} onClick={() => dialog.current?.showModal()}>{say("Wyślij (symulacja)", "Send (simulated)")}</button>
                  <button type="button" onClick={copy}>{say("Kopiuj treść", "Copy the text")}</button>
                  {isDirty && <small>{say("Zapisz zmiany, żeby wysłać.", "Save the changes to send.")}</small>}
                </div>
              </form>
            )}
            <SaidFindings title={say("Czego dotyczy", "What it is about")} findings={content.about} />
            <ConfirmDialog dialog={dialog} title={say("Wysłać wiadomość?", "Send the message?")} verb={say("Wyślij", "Send")} busy={busy} onYes={() => void change("send", { revision: message.revision }, say("Wysłano (symulacja). Nic nie opuściło tego komputera.", "Sent (simulated). Nothing left this computer."))}>
              <p>{say("Do", "To")}: <b>{content.to}</b>. {say("To tylko symulacja: nic nie opuści tego komputera. Potem wiadomości nie można już zmienić.", "This is only a simulation: nothing will leave this computer. After it the message cannot be changed.")}</p>
            </ConfirmDialog>
          </>
        )}
      </div>
    </section>
  );
}
