import { useSyncExternalStore } from "react";

/** The same width as in globals.css. */
const NARROW = "(max-width: 900px)";
const listen = (changed: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
export const useNarrow = () => useSyncExternalStore(listen, () => matchMedia(NARROW).matches, () => false);
