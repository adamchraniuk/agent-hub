import type { LanguageModel } from "ai";
import { say } from "language";
import { asUsage } from "model-usage";
import type { ConversationTurn } from "../../../shared/types.ts";
import { checkConversation } from "./conversationChecks.ts";
import { driveScenario } from "./drive.ts";
import { checkToolExpectations } from "./toolChecks.ts";
import { fold } from "./text.ts";
import type { ExpectationResult, RunStatus, Scenario, ScenarioRun } from "./types.ts";
import { confidentialText, createWorld, DATA_NAMES, scriptedHint, todayDate } from "./world.ts";

export type NewRun = Omit<ScenarioRun, "id">;

export const TOOLS_PLAYER = "deterministic tools";

function statusOf(results: ExpectationResult[]): RunStatus {
  if (results.length === 0) return "no checks";
  return results.every((result) => result.pass) ? "pass" : "fail";
}

/** The instant check: what the tools find for the customer's words, against the expectations. No assistant takes part. */
export async function runToolChecks(scenario: Scenario, now = new Date()): Promise<NewRun> {
  const world = createWorld(scenario.today, { hint: scenario.hint, setup: scenario.setup });
  const checks = await checkToolExpectations(scenario.expectations.tools, world, DATA_NAMES);
  const transcript: ConversationTurn[] = [];
  scenario.turns.forEach((turn, index) => {
    transcript.push({ type: "message", speaker: "customer", text: turn.text });
    checks.forEach((check, position) => {
      if (scenario.expectations.tools[position]?.turn === index) transcript.push(...check.turns);
    });
  });
  checks.forEach((check, position) => {
    const turn = scenario.expectations.tools[position]?.turn;
    if (turn === undefined || turn < 0 || turn >= scenario.turns.length) transcript.push(...check.turns);
  });
  const results = checks.map((check) => check.result);
  return {
    scenarioId: scenario.id,
    mode: "tools",
    playedBy: TOOLS_PLAYER,
    ranAt: now.toISOString(),
    status: statusOf(results),
    transcript,
    results,
    notes: hintNotes(scenario),
  };
}

function hintNotes(scenario: Scenario): string[] {
  if (!scenario.hint) return [];
  const answer = scenario.hint.codes.length ? scenario.hint.codes.join(", ") : say("brak kodu", "no code");
  return [
    say(
      `Udawana podpowiedź modelu dla nieznanej drukarki: „${scenario.hint.device}” → ${answer}. Zastępuje odpowiedź modelu językowego.`,
      `Simulated model hint for an unknown printer: "${scenario.hint.device}" → ${answer}. It stands in for the language model's answer.`,
    ),
  ];
}

async function checkPlayed(scenario: Scenario, transcript: ConversationTurn[]): Promise<ExpectationResult[]> {
  return checkConversation(scenario.expectations.conversation, transcript, scenario.today, {
    world: createWorld(scenario.today, { hint: scenario.hint, setup: scenario.setup }),
    confidential: confidentialText(scenario.today),
  });
}

function related(error: unknown): unknown[] {
  const seen = new Set<unknown>();
  const queue = [error];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === null || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    const { cause, lastError, errors } = current as { cause?: unknown; lastError?: unknown; errors?: unknown };
    queue.push(cause, lastError, ...(Array.isArray(errors) ? errors : []));
  }
  return [...seen];
}

/** Rate limits and provider outages say nothing about the assistant, so they must not count as its failures. */
export function providerUnavailable(error: unknown): boolean {
  return related(error).some((item) => {
    const { statusCode, message } = item as { statusCode?: unknown; message?: unknown };
    if (statusCode === 429 || statusCode === 503) return true;
    return typeof message === "string" && /rate limit|quota|resource[_ ]exhausted|too many requests|overloaded/i.test(message);
  });
}

function errorText(error: unknown): string {
  // Provider errors carry the whole request, conversation included; the name and the start of the message are enough.
  return error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : String(error).slice(0, 300);
}

/** Plays the scenario on a real (or, in tests, scripted) model through runAgent and checks the conversation-level expectations. */
export async function runWithModel(scenario: Scenario, model: LanguageModel, playedBy: string, now = () => new Date()): Promise<NewRun> {
  const base = { scenarioId: scenario.id, mode: "model" as const, playedBy };
  try {
    const drive = await asUsage({ purpose: "scenario", source: "eval" }, () => driveScenario({
      model,
      turns: scenario.turns,
      deps: createWorld(scenario.today, { setup: scenario.setup }).deps,
      today: todayDate(scenario.today),
      ...(scenario.hint && { cartridgeHint: scriptedHint(scenario.hint) }),
    }));
    const results = await checkPlayed(scenario, drive.transcript);
    return { ...base, ranAt: now().toISOString(), status: statusOf(results), transcript: drive.transcript, results, notes: [...hintNotes(scenario), ...drive.notes] };
  } catch (error) {
    const unavailable = providerUnavailable(error);
    return {
      ...base,
      ranAt: now().toISOString(),
      status: unavailable ? "not run" : "fail",
      transcript: [],
      results: [],
      notes: unavailable ? [
            say(
              "Dostawca modelu był niedostępny (limit zapytań lub awaria); to nic nie mówi o asystencie.",
              "The model provider was unavailable (rate limit or outage); this says nothing about the assistant.",
            ),
          ] : [],
      error: errorText(error),
    };
  }
}

/** Checks a conversation played elsewhere (a person role-playing, another agent) against the conversation-level expectations. */
export async function checkTranscript(
  scenario: Scenario,
  transcript: ConversationTurn[],
  playedBy: string,
  now = new Date(),
): Promise<NewRun> {
  const notes: string[] = [];
  const said = transcript.flatMap((turn) => (turn.type === "message" && turn.speaker === "customer" ? [fold(turn.text)] : []));
  const differing = scenario.turns.flatMap((turn, index) => (said[index] === fold(turn.text) ? [] : [index + 1]));
  if (differing.length) {
    notes.push(
      say(
        `Wiadomości klienta różnią się od scenariusza w wiadomości ${differing.join(", ")} (w zapisie: ${said.length}, w scenariuszu: ${scenario.turns.length}); testy i tak wykonano.`,
        `The customer's messages differ from the scenario's at message ${differing.join(", ")} (${said.length} in the transcript, ${scenario.turns.length} in the scenario); the checks ran anyway.`,
      ),
    );
  }
  if (!transcript.some((turn) => turn.type === "tool")) {
    notes.push(
      say(
        "Zapis nie zawiera wywołań narzędzi, więc oczekiwania co do narzędzi nie są spełnione, chyba że zakazują wywołania.",
        "The transcript has no tool calls, so expectations about tools fail unless they forbid a call.",
      ),
    );
  }
  const results = await checkPlayed(scenario, transcript);
  return {
    scenarioId: scenario.id,
    mode: "transcript",
    playedBy,
    ranAt: now.toISOString(),
    status: statusOf(results),
    transcript,
    results,
    notes,
  };
}
