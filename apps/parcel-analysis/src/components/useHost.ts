import { useEffect, useRef, useState } from "react";

const LOCAL = /^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}$/;
interface HostState {
  /** The agent works on this plot in the chat, so changes by hand would clash with its answer. */
  busy: boolean;
  /** Changes when the project was changed from the chat. */
  version: string;
}

/** When the editor is shown in a frame of Agent Hub: tells it which layout is open, and hears when the agent works. */
export function useHost(open: { parcel: string; variant: number } | null): HostState & { framed: boolean; pick: (parcel: string) => boolean } {
  const [framed, setFramed] = useState(false);
  const [host, setHost] = useState<HostState>({ busy: false, version: "" });
  const origin = useRef("");
  const latest = useRef(open);
  latest.current = open;

  useEffect(() => {
    if (window.parent === window || new URLSearchParams(location.search).get("embed") !== "1") return;
    setFramed(true);
    const listen = ({ source, origin: from, data }: MessageEvent) => {
      if (source !== window.parent || !LOCAL.test(from) || data?.type !== "host") return;
      origin.current = from;
      setHost({ busy: data.busy === true, version: String(data.version ?? "") });
      if (latest.current) window.parent.postMessage({ type: "open", ...latest.current }, from);
    };
    window.addEventListener("message", listen);
    // Says nothing about the plot, because the host's address is not known yet.
    window.parent.postMessage({ type: "ready" }, "*");
    return () => window.removeEventListener("message", listen);
  }, []);

  const { parcel, variant } = open ?? {};
  useEffect(() => {
    if (origin.current && parcel) window.parent.postMessage({ type: "open", parcel, variant }, origin.current);
  }, [parcel, variant]);
  /** The host opens the plot itself, so that the conversation knows about it. False when there is no host. */
  const pick = (id: string) => {
    if (!origin.current) return false;
    window.parent.postMessage({ type: "pick", parcel: id }, origin.current);
    return true;
  };
  return { ...host, framed, pick };
}
