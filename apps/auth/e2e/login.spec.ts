import { expect, type Page, test as base } from "@playwright/test";
import { ADMIN, HUB, PASSWORD, USER } from "./people.ts";

/** Every page also has to load without an error that the policy of the pages, a script or a file caused. */
const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    page.on("console", (message) => { if (message.type() === "error" && !/status of (400|401|403|422|429|500)/.test(message.text())) errors.push(message.text()); });
    await page.route(`${HUB}**`, (route) => route.fulfill({ contentType: "text/html", body: "<title>Hub</title>" }));
    await use(page);
    expect(errors).toEqual([]);
  },
});

const email = (page: Page) => page.getByRole("textbox", { name: "E-mail" });
const password = (page: Page) => page.getByLabel(/^Hasło/).locator("visible=true");
async function signIn(page: Page, who: string, to = HUB, secret = PASSWORD) {
  await page.goto(`/login?to=${encodeURIComponent(to)}`);
  await email(page).fill(who);
  await password(page).fill(secret);
  await page.getByRole("button", { name: "Zaloguj" }).click();
}
async function openAccounts(page: Page) {
  await signIn(page, ADMIN, new URL("/accounts", test.info().project.use.baseURL).href);
  await expect(page.getByRole("heading", { level: 1, name: "Konta" })).toBeVisible();
}
const inList = (page: Page, name: string | RegExp) => page.getByRole("navigation", { name: "Konta" }).getByRole("link", { name });
const shown = (page: Page) => page.getByRole("article");
const isTooWide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const canSignIn = async (page: Page, who: string, secret = PASSWORD) => (await page.context().browser()!.newContext().then(async (context) => {
  const answer = await context.request.post(new URL("/api/auth/sign-in/email", page.url()).href, { data: { email: who, password: secret } });
  await context.close();
  return answer;
})).ok();

test("a wrong password keeps the e-mail, says so beside the form and waits in the password", async ({ page }) => {
  await signIn(page, USER, HUB, "wrong password");
  await expect(page.getByRole("alert")).toHaveText("E-mail albo hasło się nie zgadza.");
  await expect(email(page)).toHaveValue(USER);
  await expect(password(page)).toBeFocused();
  await signIn(page, "nobody@example.com", HUB, "wrong password");
  await expect(page.getByRole("alert")).toHaveText("E-mail albo hasło się nie zgadza.");
  await signIn(page, "a@b", HUB, "wrong password");
  await expect(page.getByRole("alert")).toHaveText("E-mail albo hasło się nie zgadza.");
  await signIn(page, "piotr@example.com");
  await expect(page.getByRole("alert")).toHaveText("To konto jest wyłączone.");
});

test("the button says that it works, too many attempts and no answer are said, and the password can be seen", async ({ page }) => {
  let answer = () => {};
  await page.route("**/sign-in/email", async (route) => {
    await new Promise<void>((done) => { answer = done; });
    await route.fulfill({ status: 429, json: {} });
  });
  await signIn(page, USER);
  const working = page.getByRole("button", { name: "Loguję…" });
  await expect(working).toBeDisabled();
  answer();
  await expect(page.getByRole("alert")).toHaveText("Za dużo prób. Poczekaj minutę.");
  await expect(page.getByRole("button", { name: "Zaloguj" })).toBeFocused();
  await page.getByRole("button", { name: "Pokaż hasło" }).click();
  await expect(password(page)).toHaveAttribute("type", "text");
  await page.unroute("**/sign-in/email");
  await page.route("**/sign-in/email", (route) => route.fulfill({ status: 500, json: {} }));
  await page.getByRole("button", { name: "Zaloguj" }).click();
  await expect(page.getByRole("alert")).toHaveText("Logowanie teraz nie działa. Spróbuj za chwilę.");
  await expect(password(page)).toHaveAttribute("type", "password");
  expect(page.url()).not.toContain(PASSWORD);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test("signing in goes back to where the person was, and their account signs them out", async ({ page }) => {
  await signIn(page, USER, `${HUB}?c=1`);
  await page.waitForURL(`${HUB}?c=1`);
  await page.goto(`/login?to=${encodeURIComponent(`${HUB}?c=1`)}`);
  await expect(page.getByRole("main")).toContainText("Jan Kot");
  await expect(page.getByRole("link", { name: "Konta" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Wróć" })).toHaveAttribute("href", `${HUB}?c=1`);
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await page.waitForURL(`${HUB}?c=1`);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
});

test("the mode and the language of the cookies are on the page before any script, and the buttons change them", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "agent-hub.mode", value: "dark", url: baseURL! }, { name: "agent-hub.language", value: "en", url: baseURL! }]);
  await page.route("**/assets/*.js", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/login");
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await background()).toBe("rgb(12, 24, 20)");
  expect(await page.evaluate(async () => (await document.fonts.load("16px 'Hanken Grotesk Variable'")).length)).toBeGreaterThan(0);
  await page.unroute("**/assets/*.js");
  await page.reload();
  await expect(page.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Light" }).click();
  expect(await background()).toBe("rgb(43, 92, 75)");
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  expect(await background()).toBe("rgb(43, 92, 75)");
});

test("a role and a block are asked about once, and what is typed elsewhere stays", async ({ page }) => {
  await openAccounts(page);
  await inList(page, "Nowe konto").click();
  await shown(page).getByRole("textbox", { name: "Imię" }).fill("Zoe Mak");
  await inList(page, /Jan Kot/).click();
  await expect(shown(page).getByRole("heading", { name: "Jan Kot" })).toBeFocused();
  await expect(inList(page, /Jan Kot/)).toHaveAttribute("aria-current", "true");
  await password(page).fill("half typed");

  await shown(page).getByRole("button", { name: "Daj rolę admina" }).click();
  await expect(shown(page).getByRole("button", { name: "Nie" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(shown(page).getByRole("button", { name: "Daj rolę admina" })).toBeFocused();
  await page.keyboard.press("Enter");
  await shown(page).getByRole("button", { name: "Tak, daj rolę" }).click();
  await expect(shown(page).getByText(/^Rola zmieniona na: admin.*30 sekund/)).toBeVisible();
  await expect(inList(page, /Jan Kot.*admin/)).toBeVisible();
  await shown(page).getByRole("button", { name: "Zmień na użytkownika" }).click();
  await expect(shown(page).getByText(/^Rola zmieniona na: użytkownik/)).toBeVisible();

  await shown(page).getByRole("button", { name: "Zablokuj" }).click();
  await shown(page).getByRole("button", { name: "Nie" }).click();
  expect(await canSignIn(page, USER)).toBe(true);
  await shown(page).getByRole("button", { name: "Zablokuj" }).click();
  await shown(page).getByRole("button", { name: "Tak, zablokuj" }).click();
  await expect(inList(page, /Jan Kot.*zablokowane/)).toBeVisible();
  expect(await canSignIn(page, USER)).toBe(false);
  await shown(page).getByRole("button", { name: "Odblokuj" }).click();
  await expect(shown(page).getByText(/^Konto odblokowane/)).toBeVisible();
  expect(await canSignIn(page, USER)).toBe(true);

  await expect(password(page)).toHaveValue("half typed");
  await inList(page, "Nowe konto").click();
  await expect(shown(page).getByRole("textbox", { name: "Imię" })).toHaveValue("Zoe Mak");
  await expect(page.locator(".list [aria-current]")).toHaveCount(0);
  let asked = false;
  page.once("dialog", (dialog) => { asked = dialog.type() === "beforeunload"; void dialog.accept(); });
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toBe(true);
});

test("the register says the role and the state of everybody, and a row blocks after a question", async ({ page }) => {
  await openAccounts(page);
  const register = page.getByRole("navigation", { name: "Konta" });
  const row = register.getByRole("listitem").filter({ hasText: "Olga" });
  await expect(row).toContainText(/użytkownik\s+działa/);
  await expect(register.getByRole("listitem").filter({ hasText: "Ada Lis" }).getByRole("button")).toHaveCount(0);
  const count = await register.getByText(/^Działające konta/).textContent();

  await row.getByRole("button", { name: /^Zablokuj: Olga/ }).click();
  await expect(row.getByRole("group", { name: /^Zablokować konto: Olga.*wylogowana wszędzie/ })).toBeVisible();
  await expect(row.getByRole("button", { name: "Nie" })).toBeFocused();
  await page.keyboard.press("Escape");
  expect(await canSignIn(page, "olga@example.com")).toBe(true);
  await row.getByRole("button", { name: /^Zablokuj: Olga/ }).click();
  await row.getByRole("button", { name: "Tak, zablokuj" }).click();
  await expect(register.getByRole("status")).toContainText(/^Konto zablokowane: Olga/);
  await expect(row).toContainText("zablokowane");
  await expect(register.getByText(/^Działające konta/)).not.toHaveText(count!);
  expect(await canSignIn(page, "olga@example.com")).toBe(false);
  await expect(row.getByRole("button", { name: /^Odblokuj: Olga/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(row).toContainText("działa");
  await expect(register.getByText(/^Działające konta/)).toHaveText(count!);
});

test("a new account is made, gets a new password, and an address is not taken twice", async ({ page }) => {
  await openAccounts(page);
  const fill = async (role: string) => {
    await inList(page, "Nowe konto").click();
    await shown(page).getByRole("textbox", { name: "Imię" }).fill("Iga Wilk");
    await email(page).fill("iga@example.com");
    await password(page).fill(PASSWORD);
    await shown(page).getByRole("combobox", { name: "Rola" }).selectOption(role);
    await shown(page).getByRole("button", { name: "Załóż konto" }).click();
  };
  await fill("admin");
  await shown(page).getByRole("button", { name: "Tak, załóż" }).click();
  await expect(shown(page).getByRole("heading", { name: "Iga Wilk" })).toBeFocused();
  await expect(shown(page).getByText(/^Konto założone/)).toBeVisible();
  await expect(inList(page, /Iga Wilk.*admin/)).toHaveAttribute("aria-current", "true");
  expect(await canSignIn(page, "iga@example.com")).toBe(true);

  await password(page).fill("another password");
  await page.keyboard.press("Enter");
  expect(await canSignIn(page, "iga@example.com")).toBe(true);
  await shown(page).getByRole("button", { name: "Tak, ustaw" }).click();
  await expect(shown(page).getByText(/^Hasło zmienione, a osoba wylogowana/)).toBeVisible();
  await expect(password(page)).toHaveValue("");
  expect(await canSignIn(page, "iga@example.com")).toBe(false);
  expect(await canSignIn(page, "iga@example.com", "another password")).toBe(true);

  await fill("user");
  await expect(shown(page).getByRole("alert")).toHaveText("Konto z tym adresem już jest.");
  await expect(email(page)).toHaveValue("iga@example.com");
  expect(page.url()).not.toContain("password");
});

test("a page left open by another admin says why one's own role and access stay", async ({ page }) => {
  await openAccounts(page);
  await inList(page, /Ewa Sowa/).click();
  expect((await page.request.post("/api/auth/sign-in/email", { data: { email: "ewa@example.com", password: PASSWORD }, headers: { origin: new URL(page.url()).origin } })).ok()).toBe(true);
  const why = "Własnej roli i dostępu nie zmienisz. Może to zrobić inny admin.";
  await shown(page).getByRole("button", { name: "Zmień na użytkownika" }).click();
  await expect(shown(page).getByRole("alert")).toHaveText(why);
  const register = page.getByRole("navigation", { name: "Konta" });
  await register.getByRole("button", { name: "Zablokuj: Ewa Sowa" }).click();
  await register.getByRole("button", { name: "Tak, zablokuj" }).click();
  await expect(register.getByRole("alert")).toHaveText(why);
});

test("nobody blocks or demotes themselves, and a new password of one's own signs out here", async ({ page }) => {
  await signIn(page, "ewa@example.com", new URL("/accounts", test.info().project.use.baseURL).href);
  await inList(page, /Ewa Sowa.*to Ty/).click();
  await expect(shown(page).getByRole("heading", { name: "Ewa Sowa" })).toBeVisible();
  await expect(shown(page).getByRole("button", { name: /Zablokuj|użytkownika/ })).toHaveCount(0);
  await password(page).fill("another password");
  await shown(page).getByRole("button", { name: "Ustaw hasło" }).click();
  await shown(page).getByRole("button", { name: "Tak, ustaw" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
});

test("a name with markup in it is only text", async ({ page }) => {
  await openAccounts(page);
  const name = "<img src=x onerror=alert(1)>";
  await inList(page, name).click();
  await expect(shown(page).getByRole("heading", { name })).toBeVisible();
  await shown(page).getByRole("button", { name: "Zablokuj" }).click();
  await expect(shown(page).getByText(`Zablokować konto: ${name}?`)).toBeVisible();
  await expect(page.locator("img")).toHaveCount(0);
});

test("a phone shows the list, then the details, then the list again, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  expect(await isTooWide(page)).toBe(false);
  await openAccounts(page);
  await expect(shown(page)).toHaveCount(0);
  expect(await isTooWide(page)).toBe(false);
  await inList(page, /Olga/).click();
  await expect(shown(page).getByRole("heading", { name: /^Olga/ })).toBeFocused();
  await expect(inList(page, /Olga/)).toBeHidden();
  await expect(page.getByRole("link", { name: "Lista" })).toBeInViewport({ ratio: 1 });
  expect(await isTooWide(page)).toBe(false);
  await page.getByRole("link", { name: "Lista" }).click();
  await expect(inList(page, /Olga/)).toBeFocused();
  await inList(page, "Nowe konto").click();
  await expect(shown(page).getByRole("button", { name: "Załóż konto" })).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
  await page.goBack();
  await expect(inList(page, /Olga/)).toBeVisible();
});

test("too many new guests get a page with a way to try again", async ({ page, context }) => {
  for (let i = 0; i < 4; i++) {
    await context.clearCookies();
    await context.request.get("/guest", { maxRedirects: 0 });
  }
  await context.clearCookies();
  const answer = await page.goto(`/guest?to=${encodeURIComponent(`${HUB}?c=1&d=2`)}`);
  expect(answer!.status()).toBe(429);
  await expect(page.getByRole("heading", { name: "Za dużo nowych gości naraz" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Spróbuj ponownie" })).toHaveAttribute("href", `/guest?to=${encodeURIComponent(`${HUB}?c=1&d=2`)}`);
});
