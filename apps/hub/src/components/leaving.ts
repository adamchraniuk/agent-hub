import type { Say } from "language";
import { addressIn, appAt } from "@/lib/apps";
import { isKeptInPage, isLostInPage, isUnsaved } from "ui/browser";

/** Asks before another frame takes the place of one with unsaved text. */
export const mayDropFrame = (say: Say) => !isLostInPage() || confirm(say("W oknie jest niezapisany tekst. Porzucić go?", "There is unsaved text in the window. Drop it?"));
/** Asks before a page or a conversation is left, also for what stays in it until then, such as picked files. */
export const mayLeave = (say: Say) => (isLostInPage() ? mayDropFrame(say) : !isUnsaved() || confirm(say("Masz tu tekst albo pliki, które nie są zapisane ani wysłane. Porzucić je?", "There is text here, or files, that are not saved or sent. Drop them?")));

/** Asks before the conversation beside an app is left. The screen of the app stays. */
export const mayDropTalk = (say: Say) => !isKeptInPage() || confirm(say("Masz tu pliki, które nie są wysłane. Porzucić je?", "There are files here that are not sent. Drop them?"));

/** Asks only about what this way leaves behind. In an app the screen and the conversation beside it change one without the other. */
function mayGo(address: string, say: Say): boolean {
  const [from, to] = [location.href, address].map((one) => {
    const { origin, pathname, searchParams } = new URL(one, location.href);
    const app = appAt(pathname, searchParams);
    return { app: app?.app, talk: searchParams.get("c"), page: app ? addressIn({ ...app, talk: null }) : origin + pathname };
  }) as [Spot, Spot];
  const [samePage, sameTalk] = [from.page === to.page, from.talk === to.talk];
  if (from.app && from.app === to.app) return (samePage || mayDropFrame(say)) && (sameTalk || mayDropTalk(say));
  return (samePage && sameTalk) || mayLeave(say);
}
interface Spot { app?: string; talk: string | null; page: string }

/** Links and the browser's Back to another page or conversation. The browser itself asks before the page is closed or loaded again. */
export function guardLinks(say: Say): () => void {
  const click = (event: MouseEvent) => {
    const link = (event.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link || link.target === "_blank" || link.hasAttribute("download") || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.origin !== location.origin || mayGo(link.href, say)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // Not every browser has it. There Back leaves without a question.
  const { navigation } = window as { navigation?: EventTarget };
  const travel = (event: Event) => {
    const { navigationType, destination, cancelable } = event as Event & { navigationType: string; destination: { url: string } };
    if (navigationType === "traverse" && cancelable && !mayGo(destination.url, say)) event.preventDefault();
  };
  document.addEventListener("click", click, true);
  navigation?.addEventListener("navigate", travel);
  return () => { document.removeEventListener("click", click, true); navigation?.removeEventListener("navigate", travel); };
}
