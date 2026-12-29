import { useEffect, useRef, useState } from "react";

interface HostState {
  /** The agent works on this plot in the chat, so changes by hand would clash with its answer. */
  busy: boolean;
  /** Changes when the project was changed from the chat. */
  version: string;
}

/** When the editor is shown in a frame of Agent Hub: tells it which layout is open, and hears when the agent works. */
export function useHost(hub: string, open: { parcel: string; variant: number } | null): HostState & { framed: boolean; pick: (parcel: string) => boolean } {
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
      setHost({ busy: data.busy === true, version: String(data.version ?? "") });
      if (latest.current) window.parent.postMessage({ type: "open", ...latest.current }, hub);
    };
    window.addEventListener("message", listen);
    window.parent.postMessage({ type: "ready" }, hub);
    return () => window.removeEventListener("message", listen);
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
  return { ...host, framed, pick };
}
