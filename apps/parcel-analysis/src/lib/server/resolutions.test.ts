import { afterAll, afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { squareSources } from "@/testing/cards";
import * as fake from "@/testing/fakeModel";
import { asOla } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { fixtureName } from "../demo";
import * as sources from "../sources/resolution";
import * as real from "./service";

const service = asOla(real);
const CACHE = join(process.cwd(), ".local", "cache");
/** Precinct 9999 does not exist, so the files of these plots belong to this test only. */
const [ONE, OTHER] = ["146501_1.9999.1", "126101_1.9999.1"];
const holder = globalThis as { parcelStore?: unknown };
const model = process.env.MODEL;
const plain = fake.fakeCall;
const pdf = spyOn(sources, "readResolution");
const agent = spyOn(fake, "fakeCall");
let read = "";
let files: string[] = [];

beforeAll(() => { process.env.MODEL = "fake:demo"; });
beforeEach(async () => {
  mkdirSync(CACHE, { recursive: true });
  files = readdirSync(CACHE);
  holder.parcelStore = await emptyStore();
  pdf.mockClear();
  pdf.mockImplementation(async (url) => [`Uchwała spod adresu ${url}. `.repeat(10)]);
  agent.mockImplementation((async (request: Parameters<typeof plain>[0]) => { read = request.prompt; return plain(request); }) as typeof plain);
});
afterEach(() => { for (const file of readdirSync(CACHE)) if (!files.includes(file)) rmSync(join(CACHE, file)); });
afterAll(() => {
  pdf.mockRestore();
  agent.mockRestore();
  delete holder.parcelStore;
  if (model === undefined) delete process.env.MODEL;
  else process.env.MODEL = model;
});

function plot(id: string, documentUrl: string) {
  const [plan] = squareSources().localPlans;
  writeFileSync(join(CACHE, `${fixtureName(id)}.json`), JSON.stringify(squareSources({ id, localPlans: [{ ...plan!, documentUrl }] })));
}

test("two towns whose resolutions end in the same words each get their own", async () => {
  const urls = ["https://bip.jedno.pl/uchwaly/12/download", "https://bip.drugie.pl/uchwaly/77/download"] as const;
  plot(ONE, urls[0]);
  plot(OTHER, urls[1]);
  for (const [id, url] of [[ONE, urls[0]], [OTHER, urls[1]], [ONE, urls[0]]] as const) {
    await service.readZoning(id);
    expect(read).toContain(url);
  }
  expect(pdf).toHaveBeenCalledTimes(2);
});

test("a file kept under the old name is not read", async () => {
  const old = join(CACHE, "akt-9999.json");
  writeFileSync(old, JSON.stringify(["Uchwała innego miasta. ".repeat(20)]));
  const url = "https://bip.jedno.pl/akt-9999.pdf";
  plot(ONE, url);
  await service.readZoning(ONE);
  expect(read).toContain(url);
  expect(existsSync(old)).toBe(true);
});

test("a saved demo resolution is found for its own address and not for another town's file of the same name", async () => {
  const demo = JSON.parse(readFileSync(join(process.cwd(), "fixtures/parcels/206101_1.0013.366-46.json"), "utf8")) as { localPlans: { documentUrl: string | null }[] };
  const url = demo.localPlans.find((p) => p.documentUrl)!.documentUrl!;
  plot(ONE, url);
  await service.readZoning(ONE);
  expect(pdf).not.toHaveBeenCalled();
  const same = `https://bip.jedno.pl/${url.split("/").at(-1)}`;
  plot(OTHER, same);
  await service.readZoning(OTHER);
  expect(read).toContain(same);
});
