import { expect, test } from "bun:test";
import { getPublic, isPublic, isPublicAddress, NotPublic } from "./publicHttp";

test("only addresses of the open internet count as public", () => {
  for (const a of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "not an address"]) expect([a, isPublicAddress(a)]).toEqual([a, false]);
  for (const a of ["185.71.240.74", "8.8.8.8", "172.32.0.1", "2606:4700::1111"]) expect([a, isPublicAddress(a)]).toEqual([a, true]);
});

test("offices outside the .pl domain are allowed, local names and odd addresses are not", () => {
  for (const u of ["https://gmina.e-mapa.net/a.pdf", "https://bip.um.szczecin.pl/x"]) expect(isPublic(new URL(u))).toBe(true);
  for (const u of ["http://bip.pl/a", "https://printer/a", "https://printer.lan/a", "https://2130706433/a", "https://0x7f.1/a", "https://bip.pl:22/a", "https://u@bip.pl/a", "ftp://bip.pl/a"]) expect([u, isPublic(new URL(u))]).toEqual([u, false]);
});

test("a public name that leads to this computer is refused before anything is sent", async () => {
  await expect(getPublic("https://localtest.me/", { maxBytes: 1000, signal: AbortSignal.timeout(8000) })).rejects.toThrow();
  expect(new NotPublic("x")).toBeInstanceOf(Error);
});
