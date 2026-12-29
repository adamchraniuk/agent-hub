import type { Identity, Role } from "auth-client";
import { say } from "language";
import { escape, page } from "./html.ts";

export const roleName = (role: Role) => ({ guest: say("gość", "guest"), user: say("użytkownik", "user"), admin: "admin" })[role];

export function loginPage(who: Identity | null, back: string): string {
  const to = escape(back);
  if (who && who.role !== "guest") {
    const title = say("Twoje konto", "Your account");
    return page(title, "login.js", `<main class="panel" data-back="${to}">
<h1>${title}</h1>
<p>${say("Zalogowano jako", "Signed in as")} <strong>${escape(who.name)}</strong> (${roleName(who.role)}).</p>
<p class="row"><a class="button primary" href="${to}">${say("Wróć", "Back")}</a>${who.role === "admin" ? `<a class="button" href="/accounts">${say("Konta", "Accounts")}</a>` : ""}<button type="button" id="sign-out">${say("Wyloguj", "Sign out")}</button></p>
<p id="problem" class="problem" role="alert" hidden></p>
</main>`);
  }
  return page(say("Logowanie", "Signing in"), "login.js", `<main class="panel" data-back="${to}">
<h1>${say("Zaloguj się", "Sign in")}</h1>
<p class="quiet">${say("Jedno konto działa w hubie i u każdego agenta.", "One account works in the hub and with every agent.")}</p>
<form id="sign-in" method="post">
<label class="field">E-mail<input name="email" type="email" autocomplete="username" required autofocus></label>
<label class="field">${say("Hasło", "Password")}<input name="password" type="password" autocomplete="current-password" required></label>
<p id="problem" class="problem" role="alert" hidden></p>
<button class="primary">${say("Zaloguj", "Sign in")}</button>
</form>
<p class="quiet">${say("Rozmowy, które masz jako gość, przejdą na Twoje konto. Konto zakłada administrator.", "The conversations you have as a guest will go to your account. An admin makes accounts.")}</p>
</main>`);
}
