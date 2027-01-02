import { expect, test } from "bun:test";
import type { WaitingThing } from "@/lib/contract";
import { counted, saidOf } from "./words";

const pl = <T,>(polish: T) => polish;
const en = <T,>(_: T, english: T) => english;

test("the number on the paper says what it counts, with the forms of each language", () => {
  expect([1, 2, 5, 12, 22, 25].map((n) => counted(pl, "finding", n))).toEqual(["1 uwaga", "2 uwagi", "5 uwag", "12 uwag", "22 uwagi", "25 uwag"]);
  expect([2, 9, 104].map((n) => counted(pl, "invoices", n))).toEqual(["2 faktury", "9 faktur", "104 faktury"]);
  expect([1, 9].map((n) => counted(en, "invoices", n))).toEqual(["1 invoice", "9 invoices"]);
});

test("a name inside a sentence has no colon", () => {
  const thing = { kind: "finding", title: "Błędny NIP: Drukarnia", alike: { key: "k", name: "Drukarnia", title: "Błędny NIP" } } as unknown as WaitingThing;
  expect(saidOf(pl, { things: [thing] })).toBe("Drukarnia, błędny NIP");
  expect(saidOf(pl, { things: [thing, thing], pile: "alike" })).toBe("2 uwagi, błędny NIP");
  expect(saidOf(pl, { things: [{ ...thing, title: "Faktury do sprawdzenia: 9", alike: undefined }] })).toBe("Faktury do sprawdzenia, 9");
});
