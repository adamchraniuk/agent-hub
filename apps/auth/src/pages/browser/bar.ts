import { isLanguage, say } from "language";
import { chooseLanguage } from "language/browser";
import { isMode } from "ui";
import { chooseMode, closeMenu, followMode } from "ui/browser";

const modes = [...document.querySelectorAll<HTMLButtonElement>("[data-mode-of]")];
const show = (mode: string) => { for (const button of modes) button.ariaPressed = String(button.dataset.modeOf === mode); };
followMode(show);
const menu = document.querySelector<HTMLDetailsElement>("details.menu");
if (menu) closeMenu(menu, true);

document.addEventListener("click", ({ target }) => {
  const { modeOf, language, show: shows } = (target as Element).closest("button")?.dataset ?? {};
  if (isMode(modeOf)) { chooseMode(modeOf); show(modeOf); }
  if (isLanguage(language) && language !== document.documentElement.lang) chooseLanguage(language);
  if (shows !== undefined) showPassword((target as Element).closest(".secret")!, "toggle");
});

export function showPassword(box: Element, to: "toggle" | "hidden"): void {
  const input = box.querySelector("input")!;
  const isShown = to === "toggle" && input.type === "password";
  input.type = isShown ? "text" : "password";
  box.querySelector("button")!.textContent = isShown ? say("Ukryj hasło", "Hide the password") : say("Pokaż hasło", "Show the password");
}

/** An answer to what the person did. An empty text takes it away. */
export function tell(place: HTMLElement, text: string): void {
  place.textContent = text;
  if (place.role === "alert") place.hidden = !text;
}

export const post = (path: string, body: unknown) =>
  fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
