/** Says a text in the language in which the server drew the page. */
export const pick = (pl, en) => (document.documentElement.lang === "en" ? en : pl);

for (const button of document.querySelectorAll("[data-language]")) {
  button.addEventListener("click", () => {
    document.cookie = `agent-hub.language=${button.dataset.language}; path=/; max-age=31536000; samesite=lax`;
    location.reload();
  });
}
