import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedFile } from "./fileCache";

test("a file is read again only after a change, and a failure is not kept", async () => {
  const folder = await mkdtemp(join(tmpdir(), "catalog-"));
  const file = join(folder, "parts.json");
  let reads = 0;
  const load = cachedFile(file, (text) => { reads++; return JSON.parse(text) as unknown; });
  await expect(load()).rejects.toThrow();
  await writeFile(file, "[1");
  await expect(load()).rejects.toThrow();
  await writeFile(file, "[1]");
  expect(await load()).toEqual([1]);
  expect(await load()).toEqual([1]);
  expect(reads).toBe(2);
  await writeFile(file, "[1, 2]");
  expect(await load()).toEqual([1, 2]);
  await rm(folder, { recursive: true });
});
