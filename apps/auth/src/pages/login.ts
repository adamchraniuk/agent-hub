import type { Identity, Role } from "auth-client";
import { say } from "language";
import type { Mode } from "ui";
import { escape, page, passwordField } from "./html.ts";

export const roleName = (role: Role) => ({ guest: say("gość", "guest"), user: say("użytkownik", "user"), admin: "admin" })[role];

export const roleText = (role: "user" | "admin") => role === "admin"
  ? say("Admin: widzi też przebiegi, grafy i zaplecze Northdesk oraz zarządza kontami.", "Admin: also sees runs, graphs and Northdesk's back office, and manages accounts.")
  : say("Użytkownik: rozmawia z agentami, także na ich stronach, i ma własne skille.", "User: talks with the agents, also on their pages, and has their own skills.");

export function loginPage(who: Identity | null, back: string, hub: string, mode?: Mode): string {
  const to = escape(back);
  if (who && who.role !== "guest") {
    const title = say("Twoje konto", "Your account");
    return page({ title, script: "login", mode, main: `<main class="doc sheet" data-back="${to}">
<h1>${title}</h1>
<dl class="facts">
<div><dt>${say("Zalogowano jako", "Signed in as")}</dt><dd><b>${escape(who.name)}</b></dd></div>
<div><dt>${say("Rola", "Role")}</dt><dd><b>${roleName(who.role)}</b></dd></div>
</dl>
<p>${roleText(who.role)}</p>
<p class="row"><a class="as-button main" href="${to}">${say("Wróć", "Back")}</a>${who.role === "admin" ? `<a class="as-button" href="/accounts">${say("Konta", "Accounts")}</a>` : ""}<button type="button" id="sign-out">${say("Wyloguj", "Sign out")}</button></p>
<p id="problem" class="issue bad" role="alert" hidden></p>
</main>` });
  }
  return page({ title: say("Logowanie", "Signing in"), script: "login", mode, main: `<main class="doc sheet" data-back="${to}">
<h1>${say("Zaloguj się", "Sign in")}</h1>
<p>${say("Bez konta też możesz rozmawiać z agentami, w tej przeglądarce.", "Without an account you can chat with the agents too, in this browser.")} ${say("Konto daje też własne skille, strony agentów i te same rozmowy wszędzie.", "An account also gives you your own skills, the agents' pages and the same conversations everywhere.")}</p>
<form id="sign-in" method="post">
<label class="f">E-mail<input name="email" type="email" autocomplete="username" aria-describedby="problem" required autofocus></label>
${passwordField(say("Hasło", "Password"), `autocomplete="current-password" aria-describedby="problem"`)}
<p id="problem" class="issue bad" role="alert" hidden></p>
<button class="main">${say("Zaloguj", "Sign in")}</button>
</form>
<p class="quiet">${say("Rozmowy, które masz jako gość, przejdą na Twoje konto. Konto zakłada administrator.", "The conversations you have as a guest will go to your account. An admin makes accounts.")}</p>
<p class="other"><a href="${escape(hub)}">${say("Wróć do huba bez logowania", "Back to the hub without signing in")}</a></p>
</main>` });
}

export const tooManyGuestsPage = (back: string, mode?: Mode): string => page({ title: say("Za dużo gości", "Too many guests"), script: "bar", mode, main: `<main class="doc sheet">
<h1>${say("Za dużo nowych gości naraz", "Too many new guests at once")}</h1>
<p>${say("Poczekaj minutę i spróbuj jeszcze raz.", "Wait a minute and try again.")}</p>
<p class="row"><a class="as-button main" href="/guest?to=${escape(encodeURIComponent(back))}">${say("Spróbuj ponownie", "Try again")}</a></p>
</main>` });
