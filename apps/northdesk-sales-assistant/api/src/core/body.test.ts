import { expect, test } from "bun:test";
import { createAuth } from "auth-client";
import { startTestAuth } from "auth-client/testing";
import { afterAll } from "bun:test";
import { openApp } from "../testing/app.ts";
import { AUTH } from "./tokens.ts";

const login = await startTestAuth();
afterAll(() => login.stop());
const MB = 1_000_000;
const { base, request } = await openApp();
const RULE = { kind: "customer_chat", title: "t", statement: "s", question: "q" };
const long = (length: number) => ({ ...RULE, title: "x".repeat(length) });
const answer = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

test("a body may have 2 MB, and an imported transcript 20 MB", async () => {
  expect(await answer(await request("POST", "quality/rules", long(1.9 * MB)))).toEqual([400, expect.stringContaining("title")]);
  expect(await answer(await request("POST", "quality/rules", long(2.1 * MB), undefined, { "accept-language": "en" }))).toEqual([413, expect.stringContaining("2 MB")]);
  expect((await request("POST", "chat", { messages: [], padding: "x".repeat(2.1 * MB) })).status).toBe(413);
  const transcript = (length: number) => ({ playedBy: "x".repeat(length), turns: [] });
  expect((await request("POST", "scenarios/none/runs", transcript(19 * MB))).status).toBe(400);
  expect((await request("POST", "scenarios/none/runs", transcript(21 * MB))).status).toBe(413);
});

test("a body that does not say its length is stopped at the limit too", async () => {
  const chunk = new TextEncoder().encode("x".repeat(100_000));
  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if ((sent += 1) > 30) controller.close();
      else controller.enqueue(chunk);
    },
  });
  const response = await fetch(`${base}/quality/rules`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  expect(response.status).toBe(413);
});

test("Polish letters cut between two parts of a body are read whole", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...RULE, title: "żółć" }));
  const body = new ReadableStream({
    async start(controller) {
      for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
      controller.close();
    },
  });
  const response = await fetch(`${base}/quality/rules`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  expect(await response.json()).toMatchObject({ title: "żółć" });
});

test("the login is checked before the body is read", async () => {
  const closed = await openApp(new Map<symbol, unknown>([[AUTH, createAuth({ url: login.url })]]));
  for (const body of ["not json", JSON.stringify(long(3 * MB))]) {
    for (const path of ["quality/rules", "chat"]) expect((await closed.request("POST", path, body)).status).toBe(401);
  }
});
