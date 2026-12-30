"use client";

import { useSay } from "language/react";
import { AddFiles, pasteFiles, PickedFiles } from "./FilesField";
import type { Files } from "./useFiles";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

interface Props {
  /** The panel, and the same on the whole screen. */
  name: string;
  wideName: string;
  title: string;
  /** Buttons of this panel beside the common ones. */
  tools?: ReactNode;
  /** The screen of the agent in a frame. */
  children: ReactNode;
  /** What has just happened to a result that the person saved in the panel. */
  said?: ReactNode;
  /** What to write in the field on the whole screen. */
  field: string;
  example: string;
  /** Sends a message to the agent of this panel. True when the hub took it. */
  onAsk: (text: string) => Promise<boolean>;
  /** For the next message. Missing when the agent of this panel takes none. */
  files?: Files;
  /** What the agent does now, or its last words. Shown on the whole screen, where the chat is covered. */
  note: string;
  problem: string;
  /** On the whole screen. Kept by the chat, because another plot makes this panel anew. */
  wide: boolean;
  onWide: (wide: boolean) => void;
  onClose: () => void;
}

/** The screen of an agent beside the chat, or over it on a phone and on the whole screen. */
export function SidePanel({ name, wideName, title, tools, children, said, field, example, onAsk, files, note, problem, wide, onWide, onClose }: Props) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  // The same dialog is shown in both places, because a frame moved in the document loads again and loses unsaved work.
  useEffect(() => {
    const dialog = box.current!;
    if (!wide) return;
    dialog.open = false;
    dialog.showModal();
    return () => { dialog.close(); dialog.open = true; };
  }, [wide]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if ((!draft.trim() && !files?.ready) || sending) return;
    setSending(true);
    if (await onAsk(draft)) setDraft("");
    setSending(false);
  };

  return (
    <aside className="panel side-panel" aria-label={name}>
      <dialog ref={box} open aria-label={wideName} onClose={() => { if (!box.current?.open) onWide(false); }}>
      <header className={tools ? "split with-tools" : "split"}><p className="heading">{title}</p>{tools}<button type="button" className="widen" onClick={() => onWide(!wide)}>{wide ? say("Zmniejsz", "Make smaller") : say("Cały ekran", "Full screen")}</button><button type="button" onClick={onClose} aria-label={say("Zamknij panel", "Close the panel")}>✕</button></header>
      <div className="said" role="status">{said}</div>
      {children}
      {wide && (
        <form className="ask-here" onSubmit={send}>
          <p className={problem ? "problem" : "quiet"} role="status">{problem || note}</p>
          {files && <PickedFiles files={files} />}
          <div className="composer-box">{files && <AddFiles files={files} />}<input aria-label={field} autoFocus maxLength={4000} value={draft} placeholder={example} onChange={(e) => setDraft(e.target.value)} onPaste={files && pasteFiles(files)} />
            <button type="submit" className="primary" disabled={(!draft.trim() && !files?.ready) || sending}>{say("Wyślij", "Send")}</button></div>
        </form>
      )}
      </dialog>
    </aside>
  );
}
