import type { Identity } from "auth-client";
import { say } from "language";
import { MIN_PASSWORD, type Person } from "../accounts/accounts.ts";
import { escape, page } from "./html.ts";
import { roleName } from "./login.ts";

const roles = (chosen: string) => (["user", "admin"] as const).map((role) => `<option value="${role}"${role === chosen ? " selected" : ""}>${roleName(role)}</option>`).join("");
const password = `<input name="password" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>`;

/** Nobody blocks or demotes themselves here, so the system does not lose its last admin by a wrong click. */
const row = ({ id, name, email, role, banned }: Person, me: string) => `<tr data-id="${escape(id)}">
<th scope="row">${escape(name)}<small>${escape(email)}</small></th>
<td>${id === me ? `admin (${say("Ty", "you")})` : `<select name="role" aria-label="${say("Rola", "Role")}: ${escape(name)}">${roles(role ?? "user")}</select>`}</td>
<td>${id === me ? "" : `<button type="button" data-do="${banned ? "unban" : "ban"}">${banned ? say("Odblokuj", "Unblock") : say("Zablokuj", "Block")}</button>`}</td>
<td><form class="row" data-do="password" method="post"><label>${say("Nowe hasło", "New password")} ${password}</label><button>${say("Zmień", "Change")}</button></form></td>
</tr>`;

export const peoplePage = (who: Identity, people: Person[], back: string): string => page(say("Konta", "Accounts"), "people.js", `<main class="panel wide">
<p><a href="${escape(back)}">${say("Wróć do huba", "Back to the hub")}</a></p>
<h1>${say("Konta", "Accounts")}</h1>
<p id="problem" class="problem" role="alert" hidden></p>
<p id="done" role="status"></p>
<div class="scroll"><table>
<thead><tr><th>${say("Osoba", "Person")}</th><th>${say("Rola", "Role")}</th><th>${say("Dostęp", "Access")}</th><th>${say("Hasło", "Password")}</th></tr></thead>
<tbody>${people.map((person) => row(person, who.id)).join("")}</tbody>
</table></div>
<p class="quiet">${say("Zablokowanie i zmiana hasła wylogowują tę osobę. Zmiana działa wszędzie najpóźniej po 30 sekundach.", "Blocking and a new password sign the person out. A change works everywhere after 30 seconds at the latest.")}</p>
<h2>${say("Nowe konto", "New account")}</h2>
<form id="create" method="post">
<label class="field">${say("Imię", "Name")}<input name="name" maxlength="80" required></label>
<label class="field">E-mail<input name="email" type="email" autocomplete="off" required></label>
<label class="field">${say(`Hasło, co najmniej ${MIN_PASSWORD} znaków`, `Password, at least ${MIN_PASSWORD} characters`)}${password}</label>
<label class="field">${say("Rola", "Role")}<select name="role">${roles("user")}</select></label>
<button class="primary">${say("Załóż konto", "Make the account")}</button>
</form>
</main>`);
