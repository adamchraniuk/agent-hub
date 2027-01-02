/** An encrypted copy of the database and of the waiting tasks, which counts only after a Postgres has started from it. */
import { chmodSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addressFile, rootFolder } from "./address";
import { copyDatabase, copyFolder, readCounts, tryBackup } from "./backup";
import { backupPassword, createImage, inImage } from "./diskImage";
import { answers } from "./server";
import { freePort } from "./testing";

const fail = (text: string): never => {
  console.error(text);
  process.exit(1);
};

if (process.platform !== "darwin") fail("Zaszyfrowane kopie działają tylko na macOS.");
if (process.env.DATABASE_URL?.trim() || !existsSync(addressFile())) fail("Kopia obejmuje tylko bazę, którą uruchamia „bun run start” na tym komputerze.");
const address = await Bun.file(addressFile()).text().then((text) => text.trim());
if (!(await answers(address))) fail("Baza nie działa. Uruchom ją: bun run database");

const reason = process.argv.slice(2).join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const folder = process.env.BACKUP_DIR?.trim() || join(rootFolder(), ".local", "backups");
const file = join(folder, `${[new Date().toISOString().slice(0, 19).replace(/:/g, "-"), reason].filter(Boolean).join("-")}.sparseimage`);
const unfinished = file.replace(/\.sparseimage$/, ".unfinished.sparseimage");
const redis = process.env.REDIS_DIR?.trim() || join(rootFolder(), "apps", "hub", ".local", "redis");

mkdirSync(folder, { recursive: true, mode: 0o700 });
const password = process.env.BACKUP_PASSWORD || (await backupPassword({ create: true }));
try {
  await createImage(unfinished, password);
  chmodSync(unfinished, 0o600);
  await inImage(unfinished, password, { readOnly: false }, async (inside) => {
    const rows = await copyDatabase(address, join(inside, "postgres"));
    copyFileSync(addressFile(), join(inside, "database.url"));
    if (existsSync(redis)) copyFolder(redis, join(inside, "redis"));
    writeFileSync(join(inside, "rows.json"), JSON.stringify(rows, null, 2));
  });
  const rows = await inImage(unfinished, password, { readOnly: true }, async (inside) => {
    const expected = readCounts(join(inside, "rows.json"));
    const different = await tryBackup(join(inside, "postgres"), address, expected, await freePort());
    if (different.length) throw new Error(`Próba odtworzenia pokazała inne liczby wierszy: ${different.join(", ")}. Jeśli ktoś właśnie pracował, powtórz kopię.`);
    return expected;
  });
  renameSync(unfinished, file);
  console.log(`Kopia: ${file}\nZaszyfrowana, ${Math.round(statSync(file).size / 1e6)} MB. Próba odtworzenia się udała: ${Object.keys(rows).length} tabel, ${Object.values(rows).reduce((sum, n) => sum + n, 0)} wierszy.`);
} catch (error) {
  rmSync(unfinished, { force: true });
  fail(`Kopia nie powstała. ${error instanceof Error ? error.message : String(error)}`);
}
