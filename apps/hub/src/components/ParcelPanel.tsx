"use client";

import { useSay } from "language/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { MapData } from "@/lib/contract";

const READY_MS = 10_000;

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
  onClose: () => void;
}

const PLOT = /^\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?$/;

export function ParcelPanel({ agent, id, map, version, busy, onVariant, onPick, onOther, onAsk, note, problem, onClose }: Props) {
  const say = useSay();
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "silent">("loading");
  const [attempt, setAttempt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  const [wide, setWide] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  /** Picked on the map, maybe while the agent still finishes its answer. */
  const [picked, setPicked] = useState<string | null>(null);
  const { origin } = new URL(agent);
  const latest = useRef({ version, busy, onVariant });
  latest.current = { version, busy, onVariant };

  const tell = () => frame.current?.contentWindow?.postMessage({ type: "host", busy: latest.current.busy, version: latest.current.version }, origin);
  useEffect(() => {
    const listen = ({ source, origin: from, data }: MessageEvent) => {
      if (source !== frame.current?.contentWindow || from !== origin) return;
      if (data?.type === "ready") {
        setState("ready");
        tell();
      }
      if (data?.type === "pick" && typeof data.parcel === "string" && PLOT.test(data.parcel)) setPicked(data.parcel);
      if (data?.type === "open" && data.parcel === id && Number.isInteger(data.variant) && data.variant >= 0) latest.current.onVariant(data.variant);
    };
    window.addEventListener("message", listen);
    const timer = setTimeout(() => setState((now) => (now === "loading" ? "silent" : now)), READY_MS);
    return () => { window.removeEventListener("message", listen); clearTimeout(timer); };
  }, [origin, id, attempt]);
  useEffect(() => { if (state === "ready") tell(); }, [state, version, busy]);

  useEffect(() => {
    if (!picked || busy) return;
    setPicked(null);
    onPick(picked);
  }, [picked, busy]);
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
      <dialog ref={box} open aria-label={say("Edytor działki na całym ekranie", "Plot editor on the whole screen")} onClose={() => { if (!box.current?.open) setWide(false); }}>
      <header className="split"><p className="heading">{id ? say(`Działka ${id}`, `Plot ${id}`) : say("Wybierz działkę", "Choose a plot")}</p>{id && <button type="button" disabled={busy} onClick={onOther}>{say("Inna działka", "Another plot")}</button>}<button type="button" className="widen" onClick={() => setWide(!wide)}>{wide ? say("Zmniejsz", "Make smaller") : say("Cały ekran", "Full screen")}</button><button type="button" onClick={onClose} aria-label={say("Zamknij panel", "Close the panel")}>✕</button></header>
      {state === "silent" && <p className="problem">{say("Edytor działki nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The plot editor does not answer. Check on the page “Agents” that the agent is running.")} <button type="button" className="link" onClick={() => { setState("loading"); setAttempt((n) => n + 1); }}>{say("Wczytaj ponownie", "Load again")}</button></p>}
      <iframe key={attempt} ref={frame} title={say("Edytor działki", "Plot editor")} src={`${origin}/?embed=1${id ? `&parcel=${encodeURIComponent(id)}` : map?.at ? `&at=${map.at.join(",")},${map.zoom}` : ""}`} />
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
