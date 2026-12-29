import { pick } from "./language.js";

const problem = document.querySelector("#problem");
const back = document.querySelector("main").dataset.back;

const say = (text) => {
  problem.textContent = text;
  problem.hidden = !text;
};

async function send(path, body) {
  const response = await fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return location.assign(back);
  if (response?.status === 401) say(pick("E-mail albo hasło się nie zgadza.", "The e-mail or the password is wrong."));
  else if (response?.status === 403) say(pick("To konto jest wyłączone.", "This account is turned off."));
  else if (response?.status === 429) say(pick("Za dużo prób. Poczekaj minutę.", "Too many attempts. Wait a minute."));
  else say(pick("Logowanie teraz nie działa. Spróbuj za chwilę.", "Signing in does not work now. Try again in a moment."));
}

document.querySelector("#sign-in")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  say("");
  const button = event.target.querySelector("button");
  button.disabled = true;
  const { email, password } = Object.fromEntries(new FormData(event.target));
  await send("sign-in/email", { email, password });
  button.disabled = false;
});

document.querySelector("#sign-out")?.addEventListener("click", () => send("sign-out", {}));
