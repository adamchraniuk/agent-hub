import { expect, test } from "bun:test";
import { LANGUAGE_COOKIE, languageOf, say, spoken } from "./index";
import { inLanguage, languageHeaders } from "./server";

const asks = (headers: Record<string, string>) => languageOf(new Headers(headers));

test("the choice of the person goes before the language of the browser", () => {
  expect(asks({ "accept-language": "en-US,en;q=0.9,pl;q=0.8" })).toBe("en");
  expect(asks({ "accept-language": "pl-PL,pl;q=0.9,en;q=0.8" })).toBe("pl");
  expect(asks({ "accept-language": "en-US", cookie: `a=1; ${LANGUAGE_COOKIE}=pl; b=2` })).toBe("pl");
  expect(asks({ "accept-language": "de", cookie: `${LANGUAGE_COOKIE}=xx` })).toBe("en");
});

test("a program that asks for no language gets Polish", () => {
  expect([asks({}), asks({ "accept-language": "*" }), spoken()]).toEqual(["pl", "pl", "pl"]);
});

test("work done at the same time keeps its own language", async () => {
  const later = async () => { await new Promise((done) => setTimeout(done, 5)); return [say("tak", "yes"), languageOf(new Headers(languageHeaders()))]; };
  expect(await Promise.all([inLanguage("en", later), inLanguage("pl", later)])).toEqual([["yes", "en"], ["tak", "pl"]]);
});
