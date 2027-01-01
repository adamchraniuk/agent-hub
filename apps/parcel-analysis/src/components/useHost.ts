import { useEffect, useRef, useState } from "react";
import { isMode } from "ui";
import { applyMode, isUnsaved, watchUnsaved } from "ui/browser";

interface HostState {
  /** The agent works on this plot in the chat, so changes by hand would clash with its answer. */
  busy: boolean;
  /** Changes when the project was changed from the chat. */
  version: string;
}

/** When the editor is shown in a frame of Agent Hub: tells it which layout is open, and hears when the agent works. */
export function useHost(hub: string, open: { parcel: string; variant: number } | null): HostState & { framed: boolean; pick: (parcel: string) => boolean; changed: () => void } {
  const [framed, setFramed] = useState(false);
  const [host, setHost] = useState<HostState>({ busy: false, version: "" });
  const heard = useRef(false);
  const latest = useRef(open);
  latest.current = open;

  useEffect(() => {
    if (window.parent === window || new URLSearchParams(location.search).get("embed") !== "1") return;
    setFramed(true);
    const listen = ({ source, origin: from, data }: MessageEvent) => {
      if (source !== window.parent || from !== hub || data?.type !== "host") return;
      heard.current = true;
      if (isMode(data.mode)) applyMode(data.mode);
      setHost({ busy: data.busy === true, version: String(data.version ?? "") });
      if (latest.current) window.parent.postMessage({ type: "open", ...latest.current }, hub);
    };
    /** Every listener here comes first. What none of them needs is for the window of the hub. */
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setTimeout(() => { if (!e.defaultPrevented) window.parent.postMessage({ type: "escape" }, hub); });
    };
    const unsaved = watchUnsaved(() => window.parent.postMessage({ type: "unsaved", unsaved: isUnsaved() }, hub));
    window.addEventListener("message", listen);
    window.addEventListener("keydown", escape);
    window.parent.postMessage({ type: "ready" }, hub);
    return () => { unsaved(); window.removeEventListener("message", listen); window.removeEventListener("keydown", escape); };
  }, [hub]);

  const { parcel, variant } = open ?? {};
  useEffect(() => {
    if (heard.current && parcel) window.parent.postMessage({ type: "open", parcel, variant }, hub);
  }, [hub, parcel, variant]);
  /** The host opens the plot itself, so that the conversation knows about it. False when there is no host. */
  const pick = (id: string) => {
    if (!heard.current) return false;
    window.parent.postMessage({ type: "pick", parcel: id }, hub);
    return true;
  };
  const changed = () => { if (heard.current) window.parent.postMessage({ type: "changed" }, hub); };
  return { ...host, framed, pick, changed };
}
