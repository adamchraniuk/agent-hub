import { useEffect, useRef } from "react";
import type { View } from "../../../shared/types";

interface Asks {
  /** The agent has answered, so the data may be new. */
  onAnswer: () => void;
  /** The hub shows another answer, or the person clicked an Invoice in one. */
  onView: (view: View) => void;
}
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** Talks to the hub, in whose frame the screen stands. Null: the screen stands alone. */
export function useHost(host: string | null, asks: Asks) {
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
      const { company, month, state, invoice } = data.showing.view ?? {};
      latest.current.onView({ company: textOf(company), month: textOf(month), state: textOf(state) as View["state"], invoice: textOf(invoice) });
    };
    window.addEventListener("message", listen);
    parent.postMessage({ type: "ready" }, host);
    return () => window.removeEventListener("message", listen);
  }, [host]);
}
