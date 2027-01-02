"use client";

import { useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import { holdUnsaved, shownMode, watchMode } from "ui/browser";

const READY_MS = 10_000;

interface Props {
  title: string;
  /** Shown when the screen does not answer. */
  silent: string;
  /** The screen of an agent. Another address loads it again. */
  address: string;
  busy: boolean;
  /** Changes after each answer of the agent, so that the screen loads the new state. */
  version: string;
  /** What the screen should show. A new key shows it again. */
  showing?: { key: string; view: object };
  /** A result on the screen beside its last version in the hub. */
  kept?: object;
  /** Grows when a question from the screen was not sent. */
  refused?: number;
  onSaid?: (data: Record<string, unknown>) => void;
}

/** The own screen of an agent in a frame. Both sides take messages only from the address that they know. */
export function AgentFrame({ title, silent, address, busy, version, showing, kept, refused, onSaid }: Props) {
  const say = useSay();
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "silent">("loading");
  const [attempt, setAttempt] = useState(0);
  /** A quick screen says that it is ready only once, so it loads after the hub has begun to listen. */
  const [listening, setListening] = useState(false);
  const { origin } = new URL(address);
  const latest = useRef({ busy, version, showing, kept, refused, onSaid });
  latest.current = { busy, version, showing, kept, refused, onSaid };

  const tell = () => {
    const { onSaid: _, ...told } = latest.current;
    frame.current?.contentWindow?.postMessage({ type: "host", mode: shownMode(), ...told }, origin);
  };
  useEffect(() => {
    let letGo: (() => void) | undefined;
    const listen = ({ source, origin: from, data }: MessageEvent) => {
      if (source !== frame.current?.contentWindow || from !== origin || !data) return;
      if (data.type === "ready") {
        setState("ready");
        tell();
      } else if (data.type === "unsaved") {
        letGo?.();
        letGo = data.unsaved === true ? holdUnsaved() : undefined;
      } else latest.current.onSaid?.(data);
    };
    window.addEventListener("message", listen);
    setListening(true);
    const timer = setTimeout(() => setState((now) => (now === "loading" ? "silent" : now)), READY_MS);
    return () => { letGo?.(); window.removeEventListener("message", listen); clearTimeout(timer); };
  }, [address, attempt]);
  useEffect(() => { if (state === "ready") tell(); }, [state, version, busy, showing?.key, kept, refused]);
  useEffect(() => (state === "ready" ? watchMode(tell) : undefined), [state, address]);

  return (
    <>
      {state === "silent" && <p className="problem">{silent} <button type="button" className="txt" onClick={() => { setState("loading"); setAttempt((n) => n + 1); }}>{say("Wczytaj ponownie", "Load again")}</button></p>}
      {listening && <iframe key={attempt} ref={frame} title={title} src={address} />}
    </>
  );
}
