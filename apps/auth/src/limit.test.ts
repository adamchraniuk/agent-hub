import { expect, test } from "bun:test";
import { openService } from "./testing/app.ts";

test("guessing a password is stopped, whatever address the guesser claims", async () => {
  const { request, addPerson } = await openService(10);
  await addPerson("ola@example.com");
  const statuses: number[] = [];
  for (let i = 0; i < 12; i++) {
    statuses.push((await request("/api/auth/sign-in/email", { json: { email: "ola@example.com", password: "wrong password" }, headers: { "x-forwarded-for": `10.0.0.${i}` } })).status);
  }
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
  expect(statuses.slice(10)).toEqual([429, 429]);
});
