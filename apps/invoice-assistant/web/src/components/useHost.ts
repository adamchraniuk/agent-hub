import { useEffect, useRef, useState } from "react";
import { isMode } from "ui";
import { applyMode, isUnsaved, watchUnsaved } from "ui/browser";
import type { Made, View } from "../../../shared/types";

type Result = Pick<Made, "kind" | "key">;
/** The last version of a result in the hub, null when it keeps none. `same`: the result of now would add no new one. */
export interface Kept extends Result {
  version: number | null;
  same: boolean;
}
export interface Host {
  /** The hub gets only the key and asks the agent for the rest. */
  keep: (made: Result) => void;
  /** Asks whether the result is kept. The answer comes in `kept`. */
  compare: (made: Result) => void;
  /** Sends a question to the agent, as the person would write it. */
  ask: (text: string) => void;
  /** Something on the screen may have changed what waits for the person. */
  changed: () => void;
  /** The last answer, which may be about another result. */
  kept: Kept | undefined;
}
interface Asks {
  /** The agent has answered, so the data may be new, or the hub could not ask it. `busy`: it still works on something. */
  onAnswer: (busy: boolean) => void;
  /** The hub shows another answer, or the person clicked an Invoice in one. */
  onView: (view: View) => void;
}
const textOf = (value: unknown) => (typeof value === "string" ? value : "");
const resultOf = ({ kind, key }: Result) => ({ kind, key });

/** Talks to the hub, in whose frame the screen stands. Null: the screen stands alone. */
export function useHost(host: string | null, asks: Asks): Host | null {
  const latest = useRef(asks);
  latest.current = asks;
  const [kept, setKept] = useState<Host["kept"]>();
  useEffect(() => {
    if (!host) return;
    let version: string | undefined;
    let refused: unknown;
    let shown: string | undefined;
    const listen = ({ source, origin, data }: MessageEvent) => {
      if (source !== parent || origin !== host || data?.type !== "host") return;
      if (isMode(data.mode)) applyMode(data.mode);
      if (version !== undefined && (version !== data.version || refused !== data.refused)) latest.current.onAnswer(data.busy === true);
      version = textOf(data.version);
      refused = data.refused;
      setKept(data.kept);
      if (typeof data.showing?.key !== "string" || data.showing.key === shown) return;
      shown = data.showing.key;
      const { company, month, state, invoice, message, import: waiting, finding, tab } = data.showing.view ?? {};
      latest.current.onView({ company: textOf(company), month: textOf(month), state: textOf(state) as View["state"], invoice: textOf(invoice), message: textOf(message), import: textOf(waiting), finding: textOf(finding), tab: textOf(tab) as View["tab"] });
    };
    /** Every listener here comes first. What none of them needs is for the window of the hub. */
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setTimeout(() => { if (!event.defaultPrevented) parent.postMessage({ type: "escape" }, host); });
    };
    const unsaved = () => parent.postMessage({ type: "unsaved", unsaved: isUnsaved() }, host);
    const stop = watchUnsaved(unsaved);
    window.addEventListener("message", listen);
    window.addEventListener("keydown", escape);
    parent.postMessage({ type: "ready" }, host);
    return () => { stop(); window.removeEventListener("message", listen); window.removeEventListener("keydown", escape); };
  }, [host]);
  const [talk] = useState(() => {
    const say = (message: object) => parent.postMessage(message, host!);
    return { keep: (made: Result) => say({ type: "artifact", ...resultOf(made) }), compare: (made: Result) => say({ type: "compare", ...resultOf(made) }), ask: (text: string) => say({ type: "ask", text }), changed: () => say({ type: "changed" }) };
  });
  return host ? { ...talk, kept } : null;
}
