import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { FILES } from "./files.ts";

const folder = join(import.meta.dir, "../../../.local/evals");
await mkdir(folder, { recursive: true });
for (const { name, content } of FILES) await Bun.write(join(folder, name), await content());
await Bun.write(join(folder, "answers.json"), JSON.stringify(FILES.map(({ name, kind, paper, outOfScope }) => ({ name, kind, outOfScope, ...paper })), null, 2));
console.log(`${FILES.length}: ${folder}`);
