import { say } from "language";
import { post, showPassword, tell } from "./bar.ts";

const problem = document.querySelector<HTMLElement>("#problem")!;
const back = document.querySelector("main")!.dataset.back!;

/** Null when it worked and the browser is on its way back. */
async function send(button: HTMLButtonElement, working: string, path: string, body: unknown): Promise<number | null> {
  const name = button.textContent;
  tell(problem, "");
  button.disabled = true;
  button.textContent = working;
  const response = await post(path, body);
  if (response?.ok) {
    location.assign(back);
    return null;
  }
  button.disabled = false;
  button.textContent = name;
  return response?.status ?? 0;
}
const NOT_NOW = say("Logowanie teraz nie działa. Spróbuj za chwilę.", "Signing in does not work now. Try again in a moment.");
const WRONG = say("E-mail albo hasło się nie zgadza.", "The e-mail or the password is wrong.");
const PROBLEMS: Record<number, string> = {
  // Better Auth answers 400 to an address that the browser lets through, such as "a@b".
  400: WRONG,
  401: WRONG,
  403: say("To konto jest wyłączone.", "This account is turned off."),
  429: say("Za dużo prób. Poczekaj minutę.", "Too many attempts. Wait a minute."),
};

const form = document.querySelector<HTMLFormElement>("#sign-in");
form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector<HTMLButtonElement>("button.main")!;
  if (button.disabled) return;
  const { email, password } = Object.fromEntries(new FormData(form));
  const status = await send(button, say("Loguję…", "Signing in…"), "sign-in/email", { email, password });
  if (status === null) return;
  tell(problem, PROBLEMS[status] ?? NOT_NOW);
  showPassword(form.querySelector(".secret")!, "hidden");
  const next = PROBLEMS[status] === WRONG ? form.querySelector<HTMLInputElement>("[name=password]")! : status === 403 ? form.querySelector<HTMLInputElement>("[name=email]")! : button;
  next.focus();
  if (next instanceof HTMLInputElement) next.select();
});

document.querySelector<HTMLButtonElement>("#sign-out")?.addEventListener("click", async ({ currentTarget }) => {
  const button = currentTarget as HTMLButtonElement;
  if (await send(button, say("Wylogowuję…", "Signing out…"), "sign-out", {}) === null) return;
  tell(problem, say("Nie udało się wylogować. Spróbuj ponownie.", "Signing out did not work. Try again."));
  button.focus();
});

// The browser may show a kept copy of the page, drawn for somebody who has signed in or out since then.
window.addEventListener("pageshow", ({ persisted }) => { if (persisted) location.reload(); });
