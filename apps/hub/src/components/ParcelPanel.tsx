"use client";

import { useSay } from "language/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { MapData } from "@/lib/contract";
import { PlotFrame } from "./PlotFrame";

interface Props {
  /** Address of the plots agent. Its own editor is shown here in a frame. */
  agent: string;
  /** Null while the user picks a plot on the map. */
  id: string | null;
  map?: MapData;
  /** Changes after each answer of the agent, so that the editor loads the new state. */
  version: string;
  busy: boolean;
  onVariant: (index: number) => void;
  onPick: (id: string) => void;
  onOther: () => void;
  /** Sends a change to the agent of this plot. True when the hub took it. */
  onAsk: (text: string) => Promise<boolean>;
  /** What the agent does now, or its last words. Shown on the whole screen, where the chat is covered. */
  note: string;
  problem: string;
  /** On the whole screen. Kept by the chat, because another plot makes this panel anew. */
  wide: boolean;
  onWide: (wide: boolean) => void;
  onClose: () => void;
}

export function ParcelPanel({ agent, id, map, version, busy, onVariant, onPick, onOther, onAsk, note, problem, wide, onWide, onClose }: Props) {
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
    if (!draft.trim() || sending) return;
    setSending(true);
    if (await onAsk(draft)) setDraft("");
    setSending(false);
  };

  return (
    <aside className="panel parcel-panel" aria-label={say("Panel działki", "Plot panel")}>
      <dialog ref={box} open aria-label={say("Edytor działki na całym ekranie", "Plot editor on the whole screen")} onClose={() => { if (!box.current?.open) onWide(false); }}>
      <header className="split"><p className="heading">{id ? say(`Działka ${id}`, `Plot ${id}`) : say("Wybierz działkę", "Choose a plot")}</p>{id && <button type="button" disabled={busy} onClick={onOther}>{say("Inna działka", "Another plot")}</button>}<button type="button" className="widen" onClick={() => onWide(!wide)}>{wide ? say("Zmniejsz", "Make smaller") : say("Cały ekran", "Full screen")}</button><button type="button" onClick={onClose} aria-label={say("Zamknij panel", "Close the panel")}>✕</button></header>
      <PlotFrame agent={agent} id={id} map={map} version={version} busy={busy} onVariant={onVariant} onPick={onPick} />
      {wide && (
        <form className="ask-here" onSubmit={send}>
          <p className={problem ? "problem" : "quiet"} role="status">{problem || note}</p>
          <div className="composer-box"><input aria-label={say("Co zmienić", "What to change")} autoFocus maxLength={4000} value={draft} placeholder={say("Napisz, co zmienić, np. więcej kwiatów przy tarasie", "Write what to change, e.g. more flowers by the terrace")} onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" className="primary" disabled={!draft.trim() || sending}>{say("Wyślij", "Send")}</button></div>
        </form>
      )}
      </dialog>
    </aside>
  );
}
