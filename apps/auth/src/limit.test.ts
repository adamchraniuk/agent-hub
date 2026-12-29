import { expect, test } from "bun:test";
import { openService } from "./testing/app.ts";

test("guessing a password is stopped, whatever address the guesser claims", async () => {
  const { request, addPerson } = await openService({ signInsPerMinute: 10 });
  await addPerson("ola@example.com");
  const statuses: number[] = [];
  for (let i = 0; i < 12; i++) {
    statuses.push((await request("/api/auth/sign-in/email", { json: { email: "ola@example.com", password: "wrong password" }, headers: { "x-forwarded-for": `10.0.0.${i}` } })).status);
  }
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
  expect(statuses.slice(10)).toEqual([429, 429]);
});

test("visitors without a cookie cannot make guests without end", async () => {
  const { request, cookieOf } = await openService({ guestsPerMinute: 3 });
  const answers: Response[] = [];
  for (let i = 0; i < 5; i++) answers.push(await request("/guest", { headers: { "x-forwarded-for": `10.0.0.${i}` } }));
  expect(answers.map(({ status }) => status)).toEqual([303, 303, 303, 429, 429]);
  expect((await request("/guest", { headers: { cookie: cookieOf(answers[0]!) } })).status).toBe(303);
});
