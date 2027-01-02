import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyDatabase, copyFolder, tryBackup } from "./backup";
import { createImage, inImage } from "./diskImage";
import { openDatabase } from "./index";
import { freePort, testDatabase } from "./testing";

const folders: string[] = [];
const folder = () => {
  const made = mkdtempSync(join(tmpdir(), "backup-test-"));
  folders.push(made);
  return made;
};
afterEach(() => { for (const one of folders.splice(0)) rmSync(one, { recursive: true, force: true }); });

test("a copy made while somebody writes starts, and has every row from before it", async () => {
  const url = await testDatabase();
  const db = openDatabase({ schema: "one", migrations: ["CREATE TABLE notes (id BIGINT GENERATED ALWAYS AS IDENTITY, text TEXT NOT NULL)", "CREATE TABLE busy (n INTEGER NOT NULL)"], url });
  await db.run("INSERT INTO notes (text) SELECT repeat('x', 500) FROM generate_series(1, 5000)");
  let writing = true;
  const writer = (async () => { for (let n = 0; writing; n++) await db.run("INSERT INTO busy VALUES ($1)", [n]); })();
  const to = join(folder(), "data");
  const counts = await copyDatabase(url, to);
  writing = false;
  await writer;
  await db.close();
  expect(counts["one.notes"]).toBe(5000);
  expect(existsSync(join(to, "postmaster.pid"))).toBe(false);
  const different = await tryBackup(to, url, counts, await freePort());
  expect(different.filter((name) => name !== "one.busy")).toEqual([]);
  expect(await tryBackup(to, url, { ...counts, "one.notes": 4999 }, await freePort())).toContain("one.notes");
}, 60_000);

test("a folder is copied without what is left out", () => {
  const [from, to] = [folder(), join(folder(), "copy")];
  writeFileSync(join(from, "kept"), "a");
  writeFileSync(join(from, "left"), "b");
  copyFolder(from, to, (name) => name === "left");
  expect([existsSync(join(to, "kept")), existsSync(join(to, "left"))]).toEqual([true, false]);
});

test.skipIf(process.platform !== "darwin")("an image opens only with its password, and its file does not show what is inside", async () => {
  const file = join(folder(), "one.sparseimage");
  await createImage(file, "right");
  await inImage(file, "right", { readOnly: false }, async (inside) => writeFileSync(join(inside, "note"), "SECRET-CONTENT".repeat(100)));
  expect(await inImage(file, "right", { readOnly: true }, async (inside) => readFileSync(join(inside, "note"), "utf8"))).toStartWith("SECRET-CONTENT");
  expect(readFileSync(file).includes("SECRET-CONTENT")).toBe(false);
  await expect(inImage(file, "wrong", { readOnly: true }, async () => {})).rejects.toThrow();
}, 60_000);
