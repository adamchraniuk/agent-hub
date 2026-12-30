import { useEffect, useRef } from "react";
import type { Made, View } from "../../../shared/types";

interface Asks {
  /** The agent has answered, so the data may be new. */
  onAnswer: () => void;
  /** The hub shows another answer, or the person clicked an Invoice in one. */
  onView: (view: View) => void;
}
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** Talks to the hub, in whose frame the screen stands. Null: the screen stands alone. Gives the way to keep a result there: the hub gets only its key and asks the agent for the rest. */
export function useHost(host: string | null, asks: Asks): ((made: Pick<Made, "kind" | "key">) => void) | null {
  const latest = useRef(asks);
  latest.current = asks;
  useEffect(() => {
    if (!host) return;
    let version: string | undefined;
    let shown: string | undefined;
    const listen = ({ source, origin, data }: MessageEvent) => {
      if (source !== parent || origin !== host || data?.type !== "host") return;
      if (version !== undefined && version !== data.version) latest.current.onAnswer();
      version = textOf(data.version);
      if (typeof data.showing?.key !== "string" || data.showing.key === shown) return;
      shown = data.showing.key;
      const { company, month, state, invoice, message, import: waiting } = data.showing.view ?? {};
      latest.current.onView({ company: textOf(company), month: textOf(month), state: textOf(state) as View["state"], invoice: textOf(invoice), message: textOf(message), import: textOf(waiting) });
    };
    window.addEventListener("message", listen);
    parent.postMessage({ type: "ready" }, host);
    return () => window.removeEventListener("message", listen);
  }, [host]);
  return host ? ({ kind, key }) => parent.postMessage({ type: "artifact", kind, key }, host) : null;
}
