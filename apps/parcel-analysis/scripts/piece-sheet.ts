import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { PIECE_SETS } from "@/lib/garden/pieces/piece";
import type { Order } from "./piece-sheet-page";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" }, turn: { type: "string" }, columns: { type: "string", default: "5" }, tile: { type: "string", default: "300" }, row: { type: "string", default: "6" }, "no-eye": { type: "boolean", default: false }, out: { type: "string" } },
});
const set = positionals[0] ?? "";
const samples = ["surfaces", "helpers"];
if (![...PIECE_SETS, ...samples].includes(set)) {
  console.error(`bun run pieces:sheet <set> [--only id,id] [--turn degrees] [--columns 5] [--tile 300] [--row 6] [--no-eye] [--out file.png]\nSets: ${PIECE_SETS.join(", ")}\nTo look up: ${samples.join(", ")}`);
  process.exit(1);
}
const built = await Bun.build({ entrypoints: [join(import.meta.dir, "piece-sheet-page.ts")], target: "browser" });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  page.on("console", (m) => { if (m.type() === "error" || m.text().includes("THREE")) console.error(m.text()); });
  page.on("pageerror", (e) => console.error(e.message));
  await page.setContent("<!doctype html><html lang='pl'><body></body></html>");
  await page.addScriptTag({ content: await built.outputs[0]!.text(), type: "module" });
  await page.waitForFunction(() => "drawSheet" in window);
  const order: Order = { set, ids: values.only?.split(",") ?? [], turn: values.turn === undefined ? undefined : (Number(values.turn) * Math.PI) / 180, columns: Number(values.columns), tile: Number(values.tile), eye: !values["no-eye"] && !samples.includes(set), row: Number(values.row) };
  const url = await page.evaluate((o) => window.drawSheet(o), order);
  const out = resolve(values.out ?? `test-results/pieces/${set}.png`);
  mkdirSync(dirname(out), { recursive: true });
  await Bun.write(out, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
  console.log(out);
} finally {
  await browser.close();
}
