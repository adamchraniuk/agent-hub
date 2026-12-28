import { expect, test } from "bun:test";
import { createJevJudge } from "./jev.ts";
import type { JudgeFailure } from "./types.ts";

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

test("noul returns the probability from the answer", async () => {
  const judge = createJevJudge({
    apiKey: "key",
    fetchImpl: fakeFetch({ model: "jev-1.14.0", answers: { q: { type: "noul", noul: 0.83 } } }),
  });
  expect(await judge.noul({ id: "q", instructions: "x", state: {} })).toBe(0.83);
});

test("choice returns the chosen option with its own probability", async () => {
  const judge = createJevJudge({
    apiKey: "key",
    fetchImpl: fakeFetch({
      answers: {
        q: { type: "choice", choice: "b", confidence: 0.4, probabilities: { a: 0.2, b: 0.8 } },
      },
    }),
  });
  const answer = await judge.choice({
    id: "q",
    instructions: "x",
    options: { a: "A", b: "B" },
    state: {},
  });
  expect(answer).toEqual({ option: "b", probability: 0.8 });
});

test("an option outside the question is not judged", async () => {
  const failures: JudgeFailure[] = [];
  const judge = createJevJudge({
    apiKey: "key",
    fetchImpl: fakeFetch({ answers: { q: { choice: "z", probabilities: { z: 1 } } } }),
    onFailure: (failure) => failures.push(failure),
  });
  expect(await judge.choice({ id: "q", instructions: "x", options: { a: "A" }, state: {} })).toBeNull();
  expect(failures).toEqual([{ questionId: "q", reason: "malformed_answer" }]);
});

test("a missing key, an HTTP error and a thrown fetch all give null with a reason", async () => {
  const failures: JudgeFailure[] = [];
  const onFailure = (failure: JudgeFailure) => failures.push(failure);
  const question = { id: "q", instructions: "x", state: {} };

  expect(await createJevJudge({ apiKey: undefined, onFailure }).noul(question)).toBeNull();
  expect(
    await createJevJudge({ apiKey: "key", fetchImpl: fakeFetch({}, 429), onFailure }).noul(question),
  ).toBeNull();
  const throwing = (async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  expect(await createJevJudge({ apiKey: "key", fetchImpl: throwing, onFailure }).noul(question)).toBeNull();

  expect(failures.map((failure) => failure.reason)).toEqual([
    "no_api_key",
    "http_429",
    "network_error",
  ]);
});

test("choiceDistribution asks the same choice question and keeps every known option's probability", async () => {
  const bodies: unknown[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(
      JSON.stringify({
        answers: { q: { type: "choice", choice: "b", probabilities: { a: 0.2, b: 0.7, stray: 0.1 } } },
      }),
    );
  }) as unknown as typeof fetch;
  const judge = createJevJudge({ apiKey: "key", fetchImpl });
  const question = { id: "q", instructions: "x", options: { a: "A", b: "B" }, state: { s: 1 } };

  expect(await judge.choiceDistribution?.(question)).toEqual({
    option: "b",
    probability: 0.7,
    probabilities: { a: 0.2, b: 0.7 },
  });
  expect(await judge.choice(question)).toEqual({ option: "b", probability: 0.7 });
  expect(bodies[0]).toEqual(bodies[1]);
});

test("choiceDistribution gives null with a reason when the chosen option is unknown", async () => {
  const failures: JudgeFailure[] = [];
  const judge = createJevJudge({
    apiKey: "key",
    fetchImpl: fakeFetch({ answers: { q: { choice: "z", probabilities: { a: 0.4, z: 0.6 } } } }),
    onFailure: (failure) => failures.push(failure),
  });
  expect(await judge.choiceDistribution?.({ id: "q", instructions: "x", options: { a: "A" }, state: {} })).toBeNull();
  expect(failures).toEqual([{ questionId: "q", reason: "malformed_answer" }]);
});
