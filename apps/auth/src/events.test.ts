import { expect, test } from "bun:test";
import { makeAdmin } from "./accounts/makeAdmin.ts";
import { openService, PASSWORD } from "./testing/app.ts";

const { request, signIn, guest, addPerson, accounts } = await openService();
const post = (path: string, json: unknown, cookie = "") => request(`/api/auth/${path}`, { json, headers: { cookie } });
const last = async (many: number) => (await accounts.log.list()).slice(0, many).toReversed().map(({ event, person, role, thing, failed, detail }): Record<string, unknown> => ({ event, person, role, thing, failed, detail }));

test("signing in and out has its events, also when a guest becomes the account", async () => {
  const id = await addPerson("ola@example.com");
  const cookie = await signIn("ola@example.com", await guest());
  await post("sign-out", {}, cookie);
  const ola = { person: id, role: "user", failed: false, detail: null };
  const events = await last(3);
  expect(events).toContainEqual({ ...ola, event: "signed-in", thing: null });
  expect(events).toContainEqual({ ...ola, event: "guest-joined", thing: expect.any(String) });
  expect(events.at(-1)).toEqual({ ...ola, event: "signed-out", thing: null });
});

test("a sign-in that failed names the account when there is one, and never what was typed", async () => {
  const id = await addPerson("jan@example.com");
  await post("sign-in/email", { email: "jan@example.com", password: "not the right one" });
  await post("sign-in/email", { email: "my-secret@example.com", password: "not the right one" });
  const wrong = { event: "signed-in", person: null, role: null, failed: true, detail: null };
  expect(await last(2)).toEqual([{ ...wrong, thing: id }, { ...wrong, thing: null }]);
  const all = JSON.stringify(await accounts.log.list());
  for (const typed of ["my-secret", "not the right", "jan@example.com"]) expect(all).not.toContain(typed);
});

test("what an admin does with accounts has its events, and a stranger's try has none", async () => {
  const boss = await addPerson("boss@example.com", "admin");
  const cookie = await signIn("boss@example.com");
  const made = ((await (await post("admin/create-user", { email: "ala@example.com", password: PASSWORD, name: "Ala", role: "user" }, cookie)).json()) as { user: { id: string } }).user.id;
  await post("admin/set-role", { userId: made, role: "admin" }, cookie);
  await post("admin/set-user-password", { userId: made, newPassword: `${PASSWORD} 2` }, cookie);
  await post("admin/ban-user", { userId: made }, cookie);
  await post("admin/unban-user", { userId: made }, cookie);
  const by = { person: boss, role: "admin", thing: made, failed: false, detail: null };
  const events = [{ ...by, event: "account-made", detail: "user" }, { ...by, event: "role-set", detail: "admin" }, { ...by, event: "password-set" }, { ...by, event: "blocked" }, { ...by, event: "unblocked" }];
  expect(await last(5)).toEqual(events);
  await post("admin/ban-user", { userId: boss });
  expect(await last(5)).toEqual(events);
  const plain = await addPerson("eva@example.com");
  await post("admin/set-role", { userId: plain, role: "admin" }, await signIn("eva@example.com"));
  expect(await last(1)).toMatchObject([{ event: "role-set", person: plain, role: "user", failed: true }]);
});

test("the command that makes an admin leaves events too", async () => {
  const id = await addPerson("lost@example.com");
  await makeAdmin(accounts, "lost@example.com", PASSWORD);
  expect(await last(2)).toMatchObject([{ event: "password-set", person: null, thing: id, detail: "command" }, { event: "role-set", thing: id }]);
});
