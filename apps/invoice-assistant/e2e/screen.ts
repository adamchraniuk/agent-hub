import { type FrameLocator, type Locator, type Page } from "@playwright/test";

export type Where = Page | FrameLocator;

export const rows = (where: Where) => where.getByRole("list", { name: "Faktury", exact: true }).getByRole("listitem");
/** Without the Findings that have no Invoice. */
export const invoices = (where: Where) => rows(where).filter({ has: where.locator("[id^=invoice-]") });
export const viewOf = (where: Where) => where.getByRole("region", { name: "Faktura", exact: true });
export const companyOf = (where: Where) => where.getByRole("combobox", { name: "Firma" });
export const monthOf = (where: Where) => where.getByRole("combobox", { name: "Miesiąc" });
export const chip = (where: Where, name: string | RegExp) => where.getByRole("group", { name: "Stan", exact: true }).getByRole("button", { name });
export const said = (where: Where, text: string | RegExp) => where.getByRole("status").filter({ hasText: text });
export const history = (where: Where) => where.getByRole("list", { name: /Historia importów|History of imports/ }).getByRole("listitem");
/** A Finding on the view of an Invoice or of its own. */
export const finding = (where: Where | Locator, name: string) => where.getByRole("region", { name, exact: true });
export const tab = (where: Where, name: string) => where.getByRole("navigation", { name: /^(Widok|View)$/ }).getByRole("button", { name: new RegExp(`^${name}`) });
export async function more(where: Where, name: string | RegExp) {
  await where.locator("summary").filter({ hasText: /^(Więcej|More)$/ }).click();
  await where.getByRole("button", { name }).click();
}
export const overflows = (where: Locator) => where.evaluate((root) => root.ownerDocument.documentElement.scrollWidth > root.ownerDocument.documentElement.clientWidth);
export const shoot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png` });

/** Collects what goes wrong in the page, and what the screen says to the hub around it. */
export function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
  return errors;
}
/** On the page around the frame. */
export async function listen(page: Page) {
  await page.evaluate(() => {
    const said: unknown[] = Object.assign(window, { said: [] }).said;
    addEventListener("message", ({ data }) => said.push(data));
  });
  return (type: string) => page.evaluate((type) => (window as unknown as { said: { type: string }[] }).said.filter((one) => one.type === type), type);
}
/** Stands for a message of the hub. */
export const host = (page: Page, message: object) => page.evaluate((message) => document.querySelector("iframe")!.contentWindow!.postMessage({ type: "host", ...message }, "*"), message);
