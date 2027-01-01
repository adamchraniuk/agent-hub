import { expect, test } from "bun:test";
import { MODE_COOKIE, modeOf } from "./index";

const chosen = (cookie?: string) => modeOf(new Headers(cookie ? { cookie } : {}));

test("only a known choice of the person counts, and otherwise the system decides", () => {
  expect(chosen(`a=1; ${MODE_COOKIE}=dark; b=2`)).toBe("dark");
  expect(chosen(`${MODE_COOKIE}=light`)).toBe("light");
  expect([chosen(), chosen(`${MODE_COOKIE}=blue`), chosen(`x${MODE_COOKIE}=dark`)]).toEqual([undefined, undefined, undefined]);
});

const css = await Bun.file(new URL("./tokens.css", import.meta.url)).text();
const colours = Object.fromEntries([...css.matchAll(/(--[\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(([, name, light, dark]) => [name, [light!, dark!]]));
const brightness = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => { const [x, y] = [brightness(a), brightness(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test.each([["light", 0], ["dark", 1]] as const)("text and borders of controls can be seen in the %s mode", (_, at) => {
  const of = (name: string) => colours[name]![at]!;
  const text = [["--ink", "--bg"], ["--ink", "--side"], ["--ink", "--raise"], ["--ink", "--pick"], ["--soft", "--bg"], ["--soft", "--side"], ["--soft", "--raise"], ["--act", "--bg"], ["--act", "--raise"], ["--on-act", "--act"], ["--on-act", "--act-2"], ["--warn", "--warn-bg"], ["--ok", "--ok-bg"], ["--bad", "--bad-bg"], ["--bad", "--raise"]] as const;
  for (const [ink, ground] of text) expect(`${ink} on ${ground}: ${contrast(of(ink), of(ground)) >= 4.5}`).toBe(`${ink} on ${ground}: true`);
  for (const ground of ["--bg", "--side", "--raise"]) expect(contrast(of("--edge"), of(ground))).toBeGreaterThanOrEqual(3);
});

test.each([["light", 0], ["dark", 1]] as const)("on the desk and its papers too, in the %s mode", (_, at) => {
  const of = (name: string) => colours[name]![at]!;
  const text = [["--on-desk", "--desk"], ["--on-desk", "--desk-2"], ["--on-desk-2", "--desk"], ["--on-desk-2", "--desk-2"], ["--on-thread", "--thread"], ["--thread-ink", "--paper"], ["--ink", "--paper"], ["--ink", "--mark"], ["--ink", "--note"], ["--soft", "--paper"], ["--act", "--paper"], ["--act", "--note"], ["--bad", "--paper"], ["--warn", "--paper"]] as const;
  for (const [ink, ground] of text) expect(`${ink} on ${ground}: ${contrast(of(ink), of(ground)) >= 4.5}`).toBe(`${ink} on ${ground}: true`);
  expect(contrast(of("--edge"), of("--paper"))).toBeGreaterThanOrEqual(3);
});
