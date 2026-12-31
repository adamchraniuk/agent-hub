import { expect, test } from "bun:test";
import { LANGUAGE_COOKIE, languageInCookies } from "language";
import { MODE_COOKIE, modeInCookies } from "ui";

const page = await Bun.file(new URL("../index.html", import.meta.url)).text();
const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;

function drawn(cookie: string, language: string) {
  const root = { lang: "", dataset: {} as { mode?: string } };
  new Function("document", "navigator", script)({ cookie, documentElement: root }, { language });
  return root;
}

test("the page knows the mode and the language before the app starts, from the same cookies as every app", () => {
  for (const cookie of ["", `${MODE_COOKIE}=dark`, `a=1; ${MODE_COOKIE}=light; ${LANGUAGE_COOKIE}=en`, `${LANGUAGE_COOKIE}=pl; ${MODE_COOKIE}=blue`, `x${MODE_COOKIE}=dark; x${LANGUAGE_COOKIE}=pl`]) {
    const { lang, dataset } = drawn(cookie, "en-GB");
    expect([lang, dataset.mode]).toEqual([languageInCookies(cookie) ?? "en", modeInCookies(cookie)]);
  }
  expect(drawn("", "pl-PL").lang).toBe("pl");
});
