import { expect, test } from "bun:test";
import { openDatabase } from "database";
import { z } from "zod";
import { PUT } from "@/app/api/project/route";
import { OLA, signedInAs, signedOut } from "@/testing/people";
import { emptyStore } from "@/testing/store";
import { LineFull } from "../sources/line";
import { readBody, respond, shownError } from "./respond";

test("a person never reads where the database is or what it said", async () => {
  const away = openDatabase({ schema: "parcel", migrations: [], url: "postgres://agent_hub:secret@127.0.0.1:1/agent_hub" });
  const shown = shownError(await away.all("SELECT 1").catch((error: unknown) => error));
  expect(shown).toMatch(/Spróbuj ponownie|Try again/);
  expect(shown).not.toMatch(/127\.0\.0\.1|ECONN|secret/);
});

const JSON_TYPE = { "Content-Type": "application/json" };

test("a body that is too long is refused before all of it is read", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull(to) { sent++; to.enqueue(new Uint8Array(10_000).fill(32)); } });
  await expect(readBody(new Request("http://localhost/x", { method: "POST", body: endless, headers: JSON_TYPE }), z.unknown())).rejects.toThrow("za długie");
  expect(sent).toBeLessThan(10);
  expect(await readBody(new Request("http://localhost/x", { method: "POST", body: '{"a":"ż"}', headers: JSON_TYPE }), z.object({ a: z.string() }))).toEqual({ a: "ż" });
});

test("a project has more room, but not without end", async () => {
  const holder = globalThis as { parcelStore?: unknown };
  signedInAs(OLA);
  holder.parcelStore = await emptyStore();
  try {
    const put = async (patch: object, padding: number) => (await PUT(new Request("http://localhost/x", { method: "PUT", headers: JSON_TYPE, body: JSON.stringify({ id: "206101_1.0013.366/46", patch }) + " ".repeat(padding) }))).status;
    expect([await put({ skillReason: "x" }, 1_000_000), await put({ skillReason: "x" }, 4_000_000)]).toEqual([200, 400]);
  } finally {
    delete holder.parcelStore;
    signedOut();
  }
});

test("a full line for drawings asks to try again and is not a failure of a service", async () => {
  signedInAs(OLA);
  try {
    const answer = await respond(new Request("http://localhost/x"), "guest", () => { throw new LineFull("za dużo osób"); });
    expect([answer.status, await answer.json()]).toEqual([429, { error: "za dużo osób" }]);
  } finally { signedOut(); }
});
