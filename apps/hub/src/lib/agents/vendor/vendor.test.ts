import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const NORTHDESK = join(import.meta.dir, "../../../../../northdesk-sales-assistant");
const COPIES = { "types.ts": "shared/types.ts", "salesChat.ts": "web/src/salesChat.ts", "format.ts": "web/src/format.ts", "refusal.ts": "web/src/refusal.ts", "day.ts": "shared/day.ts" };
const withoutPaths = async (path: string) => (await readFile(path, "utf8")).replace(/from "[^"]+"/g, "from");

for (const [copy, source] of Object.entries(COPIES)) {
  test(`the copy of Northdesk's ${copy} is up to date`, async () => {
    expect(await withoutPaths(join(import.meta.dir, "northdesk", copy))).toBe(await withoutPaths(join(NORTHDESK, source)));
  });
}
