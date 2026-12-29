import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { type Offers, offersSchema, PRICE_FILES, priceInfo, withPrices } from "@/lib/prices";
import { partSchema } from "@/lib/types";

const FOLDER = join(import.meta.dir, "..", "catalog");
const get = async (url: string): Promise<unknown> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
};

const names = [...new Set(Object.values(PRICE_FILES).flat())];
const files: Record<string, Offers> = Object.fromEntries(await Promise.all(names.map(async (name) =>
  [name, offersSchema.parse(await get(`https://raw.githubusercontent.com/pricify-ai/pc-hardware-prices/main/latest/json/${name}.live.json`))])));
const { rates: [rate] } = z.object({ rates: z.tuple([z.object({ mid: z.number().positive(), effectiveDate: z.iso.date() })]) }).parse(await get("https://api.nbp.pl/api/exchangerates/rates/a/usd/?format=json"));

const parts = z.array(partSchema).parse(JSON.parse(await readFile(join(FOLDER, "parts.json"), "utf8")));
const next = withPrices(parts, files, rate.mid);
await writeFile(join(FOLDER, "parts.json"), `[\n${next.map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]\n`);
await writeFile(join(FOLDER, "prices.json"), `${JSON.stringify(priceInfo(files, rate.mid, rate.effectiveDate), null, 2)}\n`);
const lost = next.filter((p) => p.price === null).map((p) => p.name);
console.log(`${next.length} parts, 1 USD = ${rate.mid} PLN.${lost.length ? ` No price now: ${lost.join("; ")}.` : ""}`);
