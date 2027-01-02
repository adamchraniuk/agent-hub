/** Unpacks an encrypted backup into an empty folder. It never touches the data of the running system. */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { copyFolder } from "./backup";
import { backupPassword, inImage } from "./diskImage";

const [image, target] = process.argv.slice(2).map((path) => resolve(process.cwd(), path));
if (!image || !target || !existsSync(image)) {
  console.error("Użycie: bun run backup:restore <plik .sparseimage> <pusty folder>");
  process.exit(1);
}
if (existsSync(target) && readdirSync(target).length) {
  console.error(`Folder nie jest pusty: ${target}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true, mode: 0o700 });
const password = process.env.BACKUP_PASSWORD || (await backupPassword({ create: false }));
await inImage(image, password, { readOnly: true }, async (inside) => copyFolder(inside, target, (name) => name.startsWith(".")));
console.log(`Kopia odtworzona w ${target}`);
