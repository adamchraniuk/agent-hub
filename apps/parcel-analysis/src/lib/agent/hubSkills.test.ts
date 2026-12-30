import { afterAll, beforeAll, expect, test } from "bun:test";
import { POST } from "@/app/api/agent/chat/route";
import { hubSkills, skilled, withHubSkills } from "agent-models/skills";
import type { ModelCall } from "./model";
import { OLA, signedInAs, signedOut } from "@/testing/people";

beforeAll(() => signedInAs(OLA));
afterAll(signedOut);

const skill = { name: "Zwięźle", description: "zawsze", content: "Pisz jednym zdaniem." };
const ask = async () => {
  let seen = "";
  const model = (async ({ system }: { system: string }) => { seen = system; }) as unknown as ModelCall;
  await Promise.resolve();
  await skilled(model)({ system: "Own rules.", prompt: "", schema: hubSkills as never });
  return seen;
};

test("the skills of one message are added after the agent's own rules, and only for that message", async () => {
  const [mine, other] = await Promise.all([withHubSkills([skill], ask), withHubSkills([], ask)]);
  expect(mine).toStartWith("Own rules.\n\n# Skills from the user");
  expect(mine).toEndWith("## Zwięźle\nWhen to use: zawsze\n\nPisz jednym zdaniem.");
  expect([other, await ask()]).toEqual(["Own rules.", "Own rules."]);
});

test("a chat refuses skills that are too long", async () => {
  const send = (content: string) => POST(new Request("http://127.0.0.1/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "x", last: null, skills: [{ ...skill, content }] }) }));
  expect((await send("x".repeat(6001))).status).toBe(400);
});
