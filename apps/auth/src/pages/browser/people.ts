import { say } from "language";
import { holdUnsaved } from "ui/browser";
import { post, showPassword, tell } from "./bar.ts";

const exists = say("Konto z tym adresem już jest.", "An account with this address already exists.");
const ownAccess = say("Własnej roli i dostępu nie zmienisz. Może to zrobić inny admin.", "You cannot change your own role and access. Another admin can.");
const KNOWN: Record<string, string> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: exists,
  USER_ALREADY_EXISTS: exists,
  YOU_CANNOT_CHANGE_YOUR_OWN_ACCESS: ownAccess,
  YOU_CANNOT_BAN_YOURSELF: ownAccess,
  PASSWORD_TOO_SHORT: say("Hasło jest za krótkie.", "The password is too short."),
  PASSWORD_TOO_LONG: say("Hasło jest za długie.", "The password is too long."),
  INVALID_EMAIL: say("Ten adres e-mail jest nieprawidłowy.", "This e-mail address is not valid."),
};
const desk = document.querySelector<HTMLElement>("main")!;
const list = document.querySelector<HTMLElement>(".list")!;
const details = document.querySelector<HTMLElement>(".details")!;
const find = <T extends HTMLElement = HTMLElement>(inside: ParentNode, selector: string) => inside.querySelector<T>(selector);

/** What went wrong, or the answer. */
async function send(path: string, body: unknown): Promise<{ problem: string } | { user?: { id: string } }> {
  const response = await post(`admin/${path}`, body);
  const answer = await response?.json().catch(() => null) as { code?: string; user?: { id: string } } | null | undefined;
  if (response?.ok) return answer ?? {};
  const isRefused = response?.status === 401 || response?.status === 403;
  return { problem: KNOWN[answer?.code ?? ""] ?? (isRefused ? say("Ta zmiana wymaga konta administratora. Odśwież stronę.", "This change needs an admin account. Refresh the page.") : say("Nie udało się zapisać zmiany. Spróbuj ponownie.", "The change could not be saved. Try again.")) };
}

/** The server draws the page anew, and only what it says about people is taken from it, so what is typed stays. */
async function refresh(): Promise<boolean> {
  const response = await fetch("/accounts").catch(() => null);
  if (!response?.ok || response.redirected) return false;
  const fresh = new DOMParser().parseFromString(await response.text(), "text/html");
  find(list, "ul")!.replaceWith(find(fresh, ".list ul")!);
  find(list, "[data-part=count]")!.replaceWith(find(fresh, "[data-part=count]")!);
  for (const article of fresh.querySelectorAll<HTMLElement>(".details article")) {
    const shown = document.getElementById(article.id);
    if (!shown) document.getElementById("new")!.before(article);
    else for (const one of article.querySelectorAll<HTMLElement>("[data-part]")) find(shown, `[data-part=${one.dataset.part}]`)?.replaceWith(one);
  }
  mark();
  return true;
}

function mark(): void {
  const shown = [...details.querySelectorAll("article")].find((article) => article.checkVisibility());
  for (const link of list.querySelectorAll("li a")) {
    if (shown && link.getAttribute("href") === `#${shown.id}`) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
}

function ask(form: HTMLFormElement, isOpen: boolean): void {
  const question = find(form, ".ask");
  if (!question || question.hidden !== isOpen) return;
  question.hidden = !isOpen;
  const go = find(form, ".go")!;
  go.hidden = isOpen;
  (isOpen ? find(question, "[data-no]")! : go).focus();
}

let release: (() => void) | undefined;
function holdTyped(): void {
  const isTyped = [...details.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")].some(({ value }) => value);
  if (isTyped) release ??= holdUnsaved(true);
  else { release?.(); release = undefined; }
}

desk.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const { path, done } = form.dataset as { path: string; done: string };
  const body = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const isYes = event.submitter?.hasAttribute("data-yes");
  if (!isYes && find(form, ".ask") && (path !== "create-user" || body.role === "admin")) return ask(form, true);

  const place = form.closest<HTMLElement>("section, .list")!;
  const [good, bad] = [find(place, "[role=status]")!, find(place, "[role=alert]")!];
  tell(good, "");
  tell(bad, "");
  const buttons = [...form.querySelectorAll("button")];
  for (const button of buttons) button.disabled = true;
  const answer = path === "set-user-password" ? await setPassword(body) : await send(path, body);
  for (const button of buttons) button.disabled = false;
  ask(form, false);
  if ("problem" in answer) {
    tell(bad, answer.problem);
    return find(form, "input:not([type=hidden])")?.focus();
  }

  form.reset();
  const secret = find(form, ".secret");
  if (secret) showPassword(secret, "hidden");
  holdTyped();
  if (path === "set-user-password" && form.closest("[data-me]")) return location.assign(`/login?to=${encodeURIComponent(location.href)}`);
  if (!(await refresh())) return tell(bad, say("Zmiana jest zapisana, ale lista się nie odświeżyła. Odśwież stronę.", "The change is saved, but the list is not up to date. Refresh the page."));
  if (path === "create-user" && answer.user) {
    const id = `u-${answer.user.id}`;
    addEventListener("hashchange", () => tell(find(document.getElementById(id)!, "header [role=status]")!, done), { once: true });
    location.hash = id;
    return;
  }
  tell(good, done);
  // The register is drawn anew, so the row has a new button.
  find(form.isConnected || place !== list ? place : find(list, `[data-row="${CSS.escape(body.userId!)}"]`)!, ".go")!.focus();
});

async function setPassword({ userId, password }: Record<string, string>) {
  const set = await send("set-user-password", { userId, newPassword: password });
  if ("problem" in set) return set;
  const out = await send("revoke-user-sessions", { userId });
  return "problem" in out ? { problem: say("Hasło jest zmienione, ale nie udało się wylogować tej osoby. Ustaw je jeszcze raz.", "The password is changed, but the person could not be signed out. Set it once more.") } : out;
}

desk.addEventListener("click", ({ target }) => {
  const no = (target as Element).closest("[data-no]");
  if (no) ask(no.closest("form")!, false);
});
desk.addEventListener("keydown", ({ key, target }) => {
  const form = (target as Element).closest("form");
  if (key === "Escape" && form) ask(form, false);
});
details.addEventListener("input", holdTyped);

window.addEventListener("hashchange", ({ oldURL }) => {
  for (const one of desk.querySelectorAll<HTMLElement>("[role=status], [role=alert]")) tell(one, "");
  mark();
  const shown = document.getElementById(location.hash.slice(1));
  if (shown) find(shown, "h2")?.focus({ preventScroll: true });
  else find(list, `a[href="${CSS.escape(new URL(oldURL).hash)}"]`)?.focus();
});
addEventListener("resize", mark);
mark();
