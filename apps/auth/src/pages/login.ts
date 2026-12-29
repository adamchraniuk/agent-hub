import type { Identity } from "auth-client";
import { escape, page } from "./html.ts";

export const ROLE_NAMES = { guest: "gość", user: "użytkownik", admin: "admin" } as const;

export function loginPage(who: Identity | null, back: string): string {
  const to = escape(back);
  if (who && who.role !== "guest") {
    return page("Twoje konto", "login.js", `<main class="panel" data-back="${to}">
<h1>Twoje konto</h1>
<p>Zalogowano jako <strong>${escape(who.name)}</strong> (${ROLE_NAMES[who.role]}).</p>
<p class="row"><a class="button primary" href="${to}">Wróć</a>${who.role === "admin" ? `<a class="button" href="/accounts">Konta</a>` : ""}<button type="button" id="sign-out">Wyloguj</button></p>
<p id="problem" class="problem" role="alert" hidden></p>
</main>`);
  }
  return page("Logowanie", "login.js", `<main class="panel" data-back="${to}">
<h1>Zaloguj się</h1>
<p class="quiet">Jedno konto działa w hubie i u każdego agenta.</p>
<form id="sign-in" method="post">
<label class="field">E-mail<input name="email" type="email" autocomplete="username" required autofocus></label>
<label class="field">Hasło<input name="password" type="password" autocomplete="current-password" required></label>
<p id="problem" class="problem" role="alert" hidden></p>
<button class="primary">Zaloguj</button>
</form>
<p class="quiet">Rozmowy, które masz jako gość, przejdą na Twoje konto. Konto zakłada administrator.</p>
</main>`);
}
