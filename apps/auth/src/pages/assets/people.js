import { pick } from "./language.js";

const problem = document.querySelector("#problem");
const done = document.querySelector("#done");
const KNOWN = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: pick("Konto z tym adresem już jest.", "An account with this address already exists."),
  USER_ALREADY_EXISTS: pick("Konto z tym adresem już jest.", "An account with this address already exists."),
  PASSWORD_TOO_SHORT: pick("Hasło jest za krótkie.", "The password is too short."),
  PASSWORD_TOO_LONG: pick("Hasło jest za długie.", "The password is too long."),
  INVALID_EMAIL: pick("Ten adres e-mail jest nieprawidłowy.", "This e-mail address is not valid."),
};

const say = (text) => {
  problem.textContent = text;
  problem.hidden = !text;
  done.textContent = "";
};

async function send(path, body) {
  say("");
  const response = await fetch(`/api/auth/admin/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return true;
  const { code } = (await response?.json().catch(() => null)) ?? {};
  say(KNOWN[code] ?? (response?.status === 401 || response?.status === 403 ? pick("Ta zmiana wymaga konta administratora. Odśwież stronę.", "This change needs an admin account. Refresh the page.") : pick("Nie udało się zapisać zmiany. Spróbuj ponownie.", "The change could not be saved. Try again.")));
  return false;
}
const userId = (element) => element.closest("tr").dataset.id;

document.querySelector("#create").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (await send("create-user", Object.fromEntries(new FormData(event.target)))) location.reload();
});

document.querySelector("tbody").addEventListener("change", async ({ target }) => {
  if (target.name !== "role") return;
  if (await send("set-role", { userId: userId(target), role: target.value })) {
    [...target.options].forEach((option) => { option.defaultSelected = option.selected; });
    done.textContent = pick("Rola zmieniona.", "Role changed.");
  } else target.value = [...target.options].find((option) => option.defaultSelected).value;
});

document.querySelector("tbody").addEventListener("click", async ({ target }) => {
  if (target.dataset.do !== "ban" && target.dataset.do !== "unban") return;
  if (await send(`${target.dataset.do}-user`, { userId: userId(target) })) location.reload();
});

document.querySelector("tbody").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const id = userId(form);
  if (!(await send("set-user-password", { userId: id, newPassword: new FormData(form).get("password") }))) return;
  form.reset();
  if (await send("revoke-user-sessions", { userId: id })) done.textContent = pick("Hasło zmienione, a osoba wylogowana.", "Password changed, and the person signed out.");
});
