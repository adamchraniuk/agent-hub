import type { Identity } from "auth-client";
import { say } from "language";
import type { Mode } from "ui";
import { MIN_PASSWORD, type Person } from "../accounts/accounts.ts";
import { escape, icon, page, passwordField } from "./html.ts";
import { roleName, roleText } from "./login.ts";

const roleOf = ({ role }: Person) => (role === "admin" ? "admin" : "user");
const newPassword = () => passwordField(say(`Hasło, co najmniej ${MIN_PASSWORD} znaków`, `Password, min. ${MIN_PASSWORD} characters`), `autocomplete="new-password" minlength="${MIN_PASSWORD}"`);
const soon = () => say("Wszędzie zadziała najpóźniej za 30 sekund.", "It works everywhere in 30 seconds at the latest.");

interface Change {
  /** The address in Better Auth's part for admins. */
  path: string;
  fields: string;
  button: string;
  /** The name of the button where its place on the page does not say whose it is. */
  label?: string;
  tone?: "main" | "no";
  /** Asked once, in place of the button. */
  ask?: { question: string; yes: string };
  done: string;
}
const change = ({ path, fields, button, label, tone, ask, done }: Change) => `<form method="post" data-path="${path}" data-done="${escape(done)}">
${fields}
<button class="go ${tone ?? ""}"${label ? ` aria-label="${escape(label)}"` : ""}>${button}</button>
${ask ? `<div class="ask" role="group" aria-label="${escape(ask.question)}" hidden><p>${escape(ask.question)}</p><button class="no" data-yes>${ask.yes}</button><button type="button" data-no>${say("Nie", "No")}</button></div>` : ""}
</form>`;
const answers = `<p class="done" role="status"></p><p class="issue bad" role="alert" hidden></p>`;
/** The script takes a fresh copy of each `data-part` from the server after a change; the rest, with what is typed there, stays. */
const part = (name: string, html: string) => `<div data-part="${name}">${html}</div>`;

const tags = (person: Person, me: string) => [
  person.id === me && `<span class="tag ok">${say("to Ty", "you")}</span>`,
  roleOf(person) === "admin" && `<span class="tag">admin</span>`,
  person.banned && `<span class="tag bad">${say("zablokowane", "blocked")}</span>`,
].filter(Boolean).join("");

const idField = (person: Person) => `<input type="hidden" name="userId" value="${escape(person.id)}">`;
const block = (person: Person, label?: string) => person.banned
  ? change({ path: "unban-user", fields: idField(person), button: say("Odblokuj", "Unblock"), label: label && say(`Odblokuj: ${label}`, `Unblock: ${label}`), done: say(`Konto odblokowane: ${person.name}. Ta osoba może się znowu zalogować.`, `The account is unblocked: ${person.name}. This person can sign in again.`) })
  : change({
    path: "ban-user", fields: idField(person), button: say("Zablokuj", "Block"), label: label && say(`Zablokuj: ${label}`, `Block: ${label}`), tone: "no",
    ask: { question: say(`Zablokować konto: ${person.name}? Ta osoba zostanie wylogowana wszędzie i nie zaloguje się, dopóki ktoś nie odblokuje jej konta.`, `Block the account: ${person.name}? This person will be signed out everywhere and cannot sign in until somebody unblocks the account.`), yes: say("Tak, zablokuj", "Yes, block") },
    done: `${say(`Konto zablokowane: ${person.name}. Ta osoba jest wylogowana.`, `The account is blocked: ${person.name}. This person is signed out.`)} ${soon()}`,
  });

const inList = (person: Person, me: string) => `<li data-row="${escape(person.id)}"><a href="#u-${escape(person.id)}"><span class="who"><b>${escape(person.name)}</b><small>${escape(person.email)}</small></span>
<span class="role">${roleName(roleOf(person))}${person.id === me ? ` <span class="tag ok">${say("to Ty", "you")}</span>` : ""}</span>
<span class="state${person.banned ? " bad" : ""}">${person.banned ? say("zablokowane", "blocked") : say("działa", "works")}</span></a>
${person.id === me ? "" : block(person, person.name)}</li>`;
const count = (people: Person[]) => {
  const working = people.filter(({ banned }) => !banned);
  const admins = working.filter((person) => roleOf(person) === "admin").length;
  return say(`Działające konta: ${working.length} z ${people.length}, w tym admini: ${admins}.`, `Accounts that work: ${working.length} of ${people.length}, admins among them: ${admins}.`);
};

const role = (person: Person, id: string) => roleOf(person) === "admin"
  ? `<p>${roleText("admin")}</p>${change({ path: "set-role", fields: `${id}<input type="hidden" name="role" value="user">`, button: say("Zmień na użytkownika", "Change to user"), done: `${say("Rola zmieniona na: użytkownik.", "The role is now: user.")} ${soon()}` })}`
  : `<p>${roleText("user")}</p>${change({
    path: "set-role", fields: `${id}<input type="hidden" name="role" value="admin">`, button: say("Daj rolę admina", "Give the admin role"),
    ask: { question: say(`Dać rolę admina: ${person.name}? Ta osoba będzie zarządzać kontami i zobaczy przebiegi, grafy i zaplecze Northdesk.`, `Give the admin role: ${person.name}? This person will manage accounts and see runs, graphs and Northdesk's back office.`), yes: say("Tak, daj rolę", "Yes, give it") },
    done: `${say("Rola zmieniona na: admin.", "The role is now: admin.")} ${soon()}`,
  })}`;

const access = (person: Person) => `<p>${person.banned
  ? say("Konto jest zablokowane: ta osoba nie może się zalogować.", "The account is blocked: this person cannot sign in.")
  : say("Konto działa. Zablokowanie wylogowuje tę osobę i nie pozwala jej się zalogować.", "The account works. Blocking signs this person out and does not let them sign in.")}</p>${block(person)}`;

/** Nobody blocks or demotes themselves here, so the system does not lose its last admin by a wrong click. */
const details = (person: Person, me: string) => {
  const isMe = person.id === me;
  const id = idField(person);
  return `<article class="doc" id="u-${escape(person.id)}"${isMe ? " data-me" : ""}>
<header><h2 tabindex="-1">${escape(person.name)}</h2><p class="quiet">${escape(person.email)}</p>${part("tags", tags(person, me))}<p class="done" role="status"></p></header>
${isMe ? `<section><h3>${say("Rola i dostęp", "Role and access")}</h3><p>${say("Własnej roli i dostępu nie zmienisz. Może to zrobić inny admin.", "You cannot change your own role and access. Another admin can.")}</p></section>` : `<section><h3>${say("Rola", "Role")}</h3>${part("role", role(person, id))}${answers}</section>
<section><h3>${say("Dostęp", "Access")}</h3>${part("access", access(person))}${answers}</section>`}
<section><h3>${say("Nowe hasło", "New password")}</h3>
<p>${isMe ? say("Nowe hasło wyloguje Cię wszędzie, także tutaj.", "A new password signs you out everywhere, also here.") : say("Nowe hasło wyloguje tę osobę. Przekaż je tej osobie, bo system go nie wyśle.", "A new password signs this person out. Pass it on to them, because the system does not send it.")}</p>
${change({
    path: "set-user-password", fields: `${id}${newPassword()}`, button: say("Ustaw hasło", "Set the password"),
    ask: isMe ? { question: say("Ustawić nowe hasło i wylogować Cię?", "Set the new password and sign you out?"), yes: say("Tak, ustaw", "Yes, set it") } : { question: say(`Ustawić nowe hasło i wylogować: ${person.name}?`, `Set the new password and sign out: ${person.name}?`), yes: say("Tak, ustaw", "Yes, set it") },
    done: `${say("Hasło zmienione, a osoba wylogowana.", "The password is changed, and the person signed out.")} ${soon()}`,
  })}${answers}</section>
</article>`;
};

const newAccount = () => `<article class="doc" id="new">
<header><h2 tabindex="-1">${say("Nowe konto", "New account")}</h2></header>
<section>${change({
  path: "create-user",
  fields: `<label class="f">${say("Imię", "Name")}<input name="name" maxlength="80" autocomplete="off" required></label>
<label class="f">E-mail<input name="email" type="email" autocomplete="off" required></label>
${newPassword()}
<label class="f">${say("Rola", "Role")}<select name="role"><option value="user">${roleName("user")}</option><option value="admin">${roleName("admin")}</option></select></label>`,
  button: say("Załóż konto", "Make the account"), tone: "main",
  ask: { question: say("Założyć konto z rolą admina? Ta osoba będzie zarządzać kontami.", "Make an account with the admin role? This person will manage accounts."), yes: say("Tak, załóż", "Yes, make it") },
  done: say("Konto założone. Przekaż tej osobie e-mail i hasło.", "The account is made. Pass on the e-mail and the password."),
})}${answers}</section>
</article>`;

export const peoplePage = (who: Identity, people: Person[], back: string, mode?: Mode): string => page({
  title: say("Konta", "Accounts"), script: "people", mode, who, link: `<a class="with-icon" href="${escape(back)}">${icon("back")}${say("Wróć do huba", "Back to the hub")}</a>`,
  main: `<main class="desk">
<nav class="doc list" aria-label="${say("Konta", "Accounts")}">
<div class="row"><h1>${say("Konta", "Accounts")}</h1><a class="as-button push" href="#new">${icon("plus")}${say("Nowe konto", "New account")}</a></div>
${part("count", `<p>${count(people)}</p>`)}
${answers}
<ul>${people.map((person) => inList(person, who.id)).join("")}</ul>
<p class="quiet">${say("Goście nie mają konta, więc nie ma ich na tej liście, a ich dane logowania znikają same, gdy nie wrócą w ciągu godziny albo skończy się ich sesja.", "Guests have no account, so they are not on this list, and their sign-in data goes by itself when they do not come back within an hour or their session is over.")}</p>
</nav>
<div class="details">
<a class="as-button back" href="#">${icon("back")}${say("Lista", "List")}</a>
${people.map((person) => details(person, who.id)).join("\n")}
${newAccount()}
</div>
</main>`,
});
