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
