const problem = document.querySelector("#problem");
const back = document.querySelector("main").dataset.back;

const say = (text) => {
  problem.textContent = text;
  problem.hidden = !text;
};

async function send(path, body) {
  const response = await fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return location.assign(back);
  if (response?.status === 401) say("E-mail albo hasło się nie zgadza.");
  else if (response?.status === 403) say("To konto jest wyłączone.");
  else if (response?.status === 429) say("Za dużo prób. Poczekaj minutę.");
  else say("Logowanie teraz nie działa. Spróbuj za chwilę.");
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
