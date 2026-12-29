import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { testDatabase } from "database/testing";

const app = resolve(import.meta.dir, "..");

test("the files of the login page are served also from a copy in a hidden folder", async () => {
  const copy = mkdtempSync(join(app, ".copy-"));
  for (const name of ["src", "tsconfig.json", "package.json"]) cpSync(join(app, name), join(copy, name), { recursive: true });
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
  const url = `http://127.0.0.1:${probe.port}`;
  await probe.stop(true);
  const service = Bun.spawn(["bun", "--no-env-file", "src/main.ts"], { cwd: copy, env: { PATH: process.env.PATH, AUTH_URL: url, DATABASE_URL: await testDatabase(), AUTH_SECRET: "a secret for tests, long enough to be one", AUTH_SERVICE_KEY: "key" }, stdout: "ignore", stderr: "ignore" });
  try {
    let answer: Response | undefined;
    for (let i = 0; !answer && i < 100; i++) {
      answer = await fetch(`${url}/assets/login.js`).catch(() => undefined);
      if (!answer) await Bun.sleep(50);
    }
    expect(answer?.status).toBe(200);
  } finally {
    service.kill();
    await service.exited;
    rmSync(copy, { recursive: true, force: true });
  }
}, 15_000);
