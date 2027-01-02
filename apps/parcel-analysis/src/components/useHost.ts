import { useEffect, useRef, useState } from "react";
import { isMode } from "ui";
import { applyMode, isUnsaved, watchUnsaved } from "ui/browser";

interface HostState {
  /** The agent works in the chat, so changes by hand would clash with its answer. */
  busy: boolean;
  /** Changes when the project was changed from the chat. */
  version: string;
}
/** Where the person is, when the screen is an app of the hub. `tab` is missing on the projects. */
export type View = Partial<Record<"tab" | "parcel" | "variant" | "step" | "at", string>>;
export type How = "pushState" | "replaceState";
/** `title`: how the hub names the project that a question is about. */
type Open = { parcel: string; variant: number; title?: string };

/** When the screen is shown in a frame of Agent Hub: tells it what is open, and hears when the agent works. `onView`: the screen is an app there, and the address of the hub names this view. */
export function useHost(hub: string, onView?: (view: View) => void) {
  const [framed, setFramed] = useState(!!onView);
  const [host, setHost] = useState<HostState>({ busy: false, version: "" });
  const heard = useRef(false);
  const latest = useRef<Open | null>(null);
  const viewed = useRef(onView);
  viewed.current = onView;

  useEffect(() => {
    if (window.parent === window || !new URLSearchParams(location.search).has("embed")) return;
    setFramed(true);
    let shown: unknown;
    const listen = ({ source, origin: from, data }: MessageEvent) => {
      if (source !== window.parent || from !== hub || data?.type !== "host") return;
      heard.current = true;
      if (isMode(data.mode)) applyMode(data.mode);
      setHost({ busy: data.busy === true, version: String(data.version ?? "") });
      if (latest.current) window.parent.postMessage({ type: "open", ...latest.current }, hub);
      if (!viewed.current || typeof data.showing?.key !== "string" || data.showing.key === shown) return;
      shown = data.showing.key;
      viewed.current(Object.fromEntries(Object.entries(data.showing.view ?? {}).filter(([, value]) => typeof value === "string" && value)));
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

  const [say] = useState(() => {
    const tell = (message: object) => { if (heard.current) window.parent.postMessage(message, hub); return heard.current; };
    return {
      opened: (open: Open | null) => { latest.current = open; if (open) tell({ type: "open", ...open }); },
      /** The host opens the plot itself, so that the conversation knows about it. False when there is no host, or when the screen is an app and opens it. */
      pick: (parcel: string) => !viewed.current && tell({ type: "pick", parcel }),
      changed: () => void tell({ type: "changed" }),
      place: (view: View, how: How) => void tell({ type: "place", ...view, how }),
    };
  });
  return { ...host, framed, ...say };
}
export type Host = ReturnType<typeof useHost>;
