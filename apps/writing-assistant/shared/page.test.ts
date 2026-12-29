import { expect, test } from "bun:test";
import { hostOf } from "./page.ts";

test("only the host is left of an address, and nothing of one without a host", () => {
  expect(["https://ola:pass@Shop.example:8443/a?b=c#d", "shop.example", "shop.example/a?b", "http://127.0.0.1:3000/x"].map(hostOf)).toEqual(["shop.example", "shop.example", "shop.example", "127.0.0.1"]);
  expect(["", "about:blank", "about:srcdoc", "file:///Users/ola/list.html", "data:text/html,<p>x", "blob:https://shop.example/1-2"].map(hostOf)).toEqual(Array(6).fill(undefined));
});
