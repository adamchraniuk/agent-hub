import type { Say } from "language";
import { isUnsaved } from "ui/browser";

/** Asks before something that takes a frame with unsaved text out of the page. */
export const mayLeave = (say: Say) => !isUnsaved() || confirm(say("W oknie jest niezapisany tekst. Porzucić go?", "There is unsaved text in the window. Drop it?"));

const placeOf = (address: string) => {
  const { origin, pathname, searchParams } = new URL(address, location.href);
  return `${origin}${pathname}?${searchParams.get("c")}`;
};

/** Links and the browser's Back to another page or conversation. The browser itself asks before the page is closed or loaded again. */
export function guardLinks(say: Say): () => void {
  const click = (event: MouseEvent) => {
    const link = (event.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link || link.target === "_blank" || link.hasAttribute("download") || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.origin !== location.origin || placeOf(link.href) === placeOf(location.href) || mayLeave(say)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // Not every browser has it. There Back leaves without a question.
  const { navigation } = window as { navigation?: EventTarget };
  const travel = (event: Event) => {
    const { navigationType, destination, cancelable } = event as Event & { navigationType: string; destination: { url: string } };
    if (navigationType === "traverse" && cancelable && placeOf(destination.url) !== placeOf(location.href) && !mayLeave(say)) event.preventDefault();
  };
  document.addEventListener("click", click, true);
  navigation?.addEventListener("navigate", travel);
  return () => { document.removeEventListener("click", click, true); navigation?.removeEventListener("navigate", travel); };
}
