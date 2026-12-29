import type { Identity } from "auth-client";
import { MIN_PASSWORD, type Person } from "../accounts/accounts.ts";
import { escape, page } from "./html.ts";
import { ROLE_NAMES } from "./login.ts";

const roles = (chosen: string) => (["user", "admin"] as const).map((role) => `<option value="${role}"${role === chosen ? " selected" : ""}>${ROLE_NAMES[role]}</option>`).join("");
const password = `<input name="password" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>`;

/** Nobody blocks or demotes themselves here, so the system does not lose its last admin by a wrong click. */
const row = ({ id, name, email, role, banned }: Person, me: string) => `<tr data-id="${escape(id)}">
<th scope="row">${escape(name)}<small>${escape(email)}</small></th>
<td>${id === me ? `${ROLE_NAMES.admin} (Ty)` : `<select name="role" aria-label="Rola: ${escape(name)}">${roles(role ?? "user")}</select>`}</td>
<td>${id === me ? "" : `<button type="button" data-do="${banned ? "unban" : "ban"}">${banned ? "Odblokuj" : "Zablokuj"}</button>`}</td>
<td><form class="row" data-do="password" method="post"><label>Nowe hasło ${password}</label><button>Zmień</button></form></td>
</tr>`;

export const peoplePage = (who: Identity, people: Person[], back: string): string => page("Konta", "people.js", `<main class="panel wide">
<p><a href="${escape(back)}">Wróć do huba</a></p>
<h1>Konta</h1>
<p id="problem" class="problem" role="alert" hidden></p>
<p id="done" role="status"></p>
<div class="scroll"><table>
<thead><tr><th>Osoba</th><th>Rola</th><th>Dostęp</th><th>Hasło</th></tr></thead>
<tbody>${people.map((person) => row(person, who.id)).join("")}</tbody>
</table></div>
<p class="quiet">Zablokowanie i zmiana hasła wylogowują tę osobę. Zmiana działa wszędzie najpóźniej po 30 sekundach.</p>
<h2>Nowe konto</h2>
<form id="create" method="post">
<label class="field">Imię<input name="name" maxlength="80" required></label>
<label class="field">E-mail<input name="email" type="email" autocomplete="off" required></label>
<label class="field">Hasło, co najmniej ${MIN_PASSWORD} znaków${password}</label>
<label class="field">Rola<select name="role">${roles("user")}</select></label>
<button class="primary">Załóż konto</button>
</form>
</main>`);
