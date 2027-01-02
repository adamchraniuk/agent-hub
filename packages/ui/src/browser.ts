export { closeMenu } from "./closeMenu";
export { holdUnsaved, isKeptInPage, isLostInPage, isUnsaved, watchUnsaved } from "./unsaved";
import { type Mode, MODE_COOKIE, modeInCookies } from "./index";

const YEAR_S = 365 * 24 * 60 * 60;

export const systemMode = (): Mode => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
export const shownMode = (): Mode => modeInCookies(document.cookie) ?? systemMode();

/** Puts the choice of the person on the page. Without one the system decides. */
export function applyMode(mode = modeInCookies(document.cookie)): void {
  if (mode) document.documentElement.dataset.mode = mode;
  else delete document.documentElement.dataset.mode;
}

/** The page does not load again, so nothing typed is lost. */
export function chooseMode(mode: Mode): void {
  document.cookie = `${MODE_COOKIE}=${mode}; path=/; max-age=${YEAR_S}; samesite=lax`;
  applyMode(mode);
}

/** Says each change of the shown mode, also one that the system makes. Returns the way to stop. */
export function watchMode(changed: () => void): () => void {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const page = new MutationObserver(changed);
  page.observe(document.documentElement, { attributeFilter: ["data-mode"] });
  system.addEventListener("change", changed);
  return () => { page.disconnect(); system.removeEventListener("change", changed); };
}

/** For the buttons of the mode: says the shown mode now and each time it changes outside them, also in another tab. Returns the way to stop. */
export function followMode(shown: (mode: Mode) => void): () => void {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const look = () => { applyMode(); shown(shownMode()); };
  look();
  system.addEventListener("change", look);
  addEventListener("focus", look);
  return () => { system.removeEventListener("change", look); removeEventListener("focus", look); };
}
