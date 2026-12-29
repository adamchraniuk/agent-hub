import { describe, expect, test } from "bun:test";
import { build, minimums, needs, PARTS } from "@/testing/parts";
import { cheapestBuild } from "./cheapest";
import { cost } from "./catalog";
import { broken, checkBuild } from "./rules";
import type { Build, Fixed, Needs, Part } from "./types";

const check = (b: Build, n: Partial<Needs> = {}, parts = PARTS) => checkBuild(parts, b, needs(n), minimums);
const failed = (b: Build, n: Partial<Needs> = {}) => broken(check(b, n)).map((r) => r.id);
const status = (id: string, b: Build, n: Partial<Needs> = {}, parts = PARTS) => check(b, n, parts).find((r) => r.id === id)?.status;

test("a good build passes every rule", () => {
  expect(check(build(), { quiet: true, wifi: true }).filter((r) => r.status !== "pass")).toEqual([]);
});

const WRONG: [string, Build, Partial<Needs>, string][] = [
  ["other socket", build({ cpu: "cpu-other" }), {}, "socket"],
  ["old memory for the board", build({ ram: "ram-old" }), {}, "ram-type"],
  ["old memory for the processor", build({ ram: "ram-old" }), {}, "cpu-ram"],
  ["four modules in two slots", build({ motherboard: "board-small", ram: "ram-big" }), {}, "ram-slots"],
  ["more memory than the board takes", build({ motherboard: "board-small", ram: "ram-big" }), {}, "ram-max"],
  ["card longer than the case", build({ gpu: "gpu-long" }), {}, "gpu-case"],
  ["cooler taller than the case", build({ case: "case-small" }), {}, "cooler-case"],
  ["board larger than the case", build({ case: "case-small" }), {}, "board-case"],
  ["power supply of another format", build({ case: "case-small" }), {}, "psu-case"],
  ["cooler for another socket", build({ cooler: "cooler-old" }), {}, "cooler-socket"],
  ["cooler too weak", build({ cooler: "cooler-low" }), {}, "heat"],
  ["SATA disk without a SATA port", build({ motherboard: "board-small", storage: "disk-sata" }), {}, "storage"],
  ["power supply too weak", build({ psu: "psu-weak" }), {}, "power"],
  ["too few card plugs", build({ psu: "psu-weak" }), {}, "gpu-plugs"],
  ["no picture", build({ cpu: "cpu-blind", gpu: null }), { use: "office" }, "picture"],
  ["no cooler", build({ cooler: null }), {}, "cooling"],
  ["no disk", build({ storage: null }), {}, "complete"],
  ["over the budget", build(), { budget: 5000 }, "budget"],
  ["no card for gaming", build({ gpu: null }), {}, "gpu-needed"],
  ["too little memory", build(), { ramGb: 64 }, "ram-size"],
  ["too small a disk", build(), { storageGb: 2000 }, "storage-size"],
  ["loud card", build({ gpu: "gpu-long" }), { quiet: true }, "quiet"],
  ["no Wi-Fi", build({ motherboard: "board-small" }), { wifi: true }, "wifi"],
  ["large case", build(), { small: true }, "small"],
  ["a part that does not exist", build({ gpu: "invented" }), {}, "known"],
];
describe("wrong builds", () => {
  for (const [name, b, n, rule] of WRONG) test(name, () => expect(failed(b, n)).toContain(rule));
});

describe("missing data never reads as met", () => {
  const UNCHECKED = new Set(["cores", "speed", "memory"]);
  const fields = PARTS.filter((p) => Object.values(build()).some((s) => "id" in s && s.id === p.id))
    .flatMap((p) => Object.keys(p).filter((f) => !["id", "kind", "name"].includes(f) && !UNCHECKED.has(f)).map((f) => [p, f] as const));
  for (const [part, field] of fields)
    test(`${part.kind}.${field}`, () => {
      const parts = PARTS.map((p) => (p === part ? ({ ...p, [field]: null } as Part) : p));
      const n: Partial<Needs> = { quiet: true, wifi: true, small: field === "small" };
      const b = field === "graphics" ? build({ gpu: null }) : field === "coolerIncluded" ? build({ cooler: null }) : field === "sata" ? build({ storage: "disk-sata" }) : build();
      const before = check(b, n);
      const after = check(b, n, parts);
      expect(after.filter((r) => r.status === "verify").length).toBeGreaterThan(before.filter((r) => r.status === "verify").length);
      expect(after.filter((r) => r.status === "pass").length).toBeLessThanOrEqual(before.filter((r) => r.status === "pass").length);
    });
  test("an owned part outside the catalogue leaves its rules open", () => {
    const b: Build = { ...build(), case: { unlisted: "Moja obudowa" } };
    for (const id of ["gpu-case", "board-case", "cooler-case", "psu-case"]) expect(status(id, b)).toBe("verify");
    expect(failed(b)).toEqual([]);
  });
});

test("an adapter for the 16-pin plug is a question, not a pass", () => {
  expect(status("gpu-plugs", build({ gpu: "gpu-long", psu: "psu-8" }))).toBe("verify");
  expect(status("cpu-plugs", build({ psu: "psu-weak" }))).toBe("verify");
});

test("owned parts cost nothing, and a missing price is not zero", () => {
  expect(cost(PARTS, build())).toBe(5900);
  expect(cost(PARTS, { ...build(), gpu: { id: "gpu", owned: true } })).toBe(3400);
  expect(cost(PARTS.map((p) => (p.id === "gpu" ? { ...p, price: null } : p)), build())).toBeNull();
});

describe("the cheapest build", () => {
  test("meets every rule and no cheaper one does", () => {
    const { build: b, price } = cheapestBuild(PARTS, {}, needs({ budget: 1000 }), minimums)!;
    expect(broken(check(b, { budget: null }))).toEqual([]);
    expect(price).toBe(550 + 500 + 400 + 300 + 2500 + 400 + 350);
  });
  test("keeps what is fixed", () => {
    const owned: Fixed = { gpu: { id: "gpu-long", owned: true }, case: { unlisted: "Stara obudowa" } };
    expect(cheapestBuild(PARTS, owned, needs(), minimums)!.build).toMatchObject(owned);
  });
  test("counts a fixed part that has to be bought, and leaves out a removed one", () => {
    expect(cheapestBuild(PARTS, { cooler: { id: "cooler", owned: false } }, needs(), minimums)!.price).toBe(5000 + 200);
    expect(cheapestBuild(PARTS, { gpu: null }, needs({ use: "office" }), { ...minimums, gpu: { "1080p": null, "1440p": null, "4k": null } })!.build.gpu).toBeUndefined();
  });
  test("works around a choice of the user that breaks a rule on its own", () => {
    const high = { ...minimums, cpu: 5 };
    expect(cheapestBuild(PARTS, {}, needs(), high)).toBeNull();
    expect(cheapestBuild(PARTS, { cpu: { id: "cpu", owned: false } }, needs(), high)!.build.cpu).toEqual({ id: "cpu", owned: false });
  });
  test("is null when nothing fits", () => expect(cheapestBuild(PARTS, {}, needs({ ramGb: 256 }), minimums)).toBeNull());
});

test("a boxed cooler with unknown height or noise is left to check", () => {
  const boxed = build({ cpu: "cpu-cheap", cooler: null });
  const find = (parts: Part[], id: string) => checkBuild(parts, boxed, needs({ quiet: true }), minimums).find((r) => r.id === id);
  const low = PARTS.map((p) => (p.id === "case" ? { ...p, coolerHeight: 48 } as Part : p));
  expect(find(low, "cooler-case")!.status).toBe("verify");
  expect(find(PARTS, "cooler-case")).toBeUndefined();
  expect(find(PARTS, "quiet")!.status).toBe("verify");
});
