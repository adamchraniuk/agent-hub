import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the server of the browser tests reaches this computer, and any other address fails at once with its name", async () => {
  const here = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("here") });
  const cwd = await mkdtemp(join(tmpdir(), "offline-"));
  try {
    const asks = `
      console.log(await (await fetch("http://127.0.0.1:${here.port}")).text());
      for (const url of ["https://uldk.gugik.gov.pl/", "http://192.0.2.1/"]) await fetch(url).catch((e) => console.log(e.cause.message));
      await new Promise((done) => (require("node:https")).get("https://mapy.geoportal.gov.pl/").on("error", (e) => done(console.log(e.message))));`;
    const run = Bun.spawn(["node", "--import", join(import.meta.dir, "offline.mjs"), "-e", `(async () => {${asks}})()`], { cwd, stdout: "pipe", stderr: "pipe" });
    const outside = ["uldk.gugik.gov.pl", "192.0.2.1", "mapy.geoportal.gov.pl"];
    expect((await new Response(run.stdout).text()).trim().split("\n")).toEqual(["here", ...outside.map((host) => `The tests ask no public service: ${host}`)]);
    expect((await readFile(join(cwd, "test-results/outside.txt"), "utf8")).trim().split("\n")).toEqual(outside);
  } finally {
    await here.stop(true);
    await rm(cwd, { recursive: true });
  }
});
