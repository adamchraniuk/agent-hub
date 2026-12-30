"use client";

import { useEffect } from "react";

/** Asks again from time to time, but only while somebody can see the page. */
export function useRefresh(reload: () => void, everyMs: number): void {
  useEffect(() => {
    const ask = () => { if (document.visibilityState === "visible") reload(); };
    const timer = setInterval(ask, everyMs);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [reload, everyMs]);
}
