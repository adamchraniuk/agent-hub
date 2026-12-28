import type { ChoiceAnswer, ChoiceDistribution } from "../judge/index.ts";
import { evidenceOption, type ConversationState, type StateTurn } from "./judgePrompt.ts";

export const MAX_EVIDENCE_TURNS = 3;

/**
 * Jev spreads one probability over all options, so each option added thins the others and the
 * half-of-top rule starts to pick up noise; every option's criterion also travels in the request.
 * Thirty is above every sample conversation (at most 25 turns) and a long customer chat.
 * Not measured on Jev yet; revisit when long recorded chats show up.
 */
export const MAX_EVIDENCE_OPTIONS = 30;

/**
 * The turns offered as options of the evidence question. A rule is kept or broken by what the
 * assistant does, so a conversation over the cap is offered without the customer's
 * turns. When even those do not fit, the question is skipped (`undefined`): an answer from a list
 * missing the real evidence would point at the wrong turn with confidence.
 */
export function evidenceCandidates(state: ConversationState): StateTurn[] | undefined {
  if (state.turns.length <= MAX_EVIDENCE_OPTIONS) return state.turns;
  const actions = state.turns.filter((turn) => !("speaker" in turn) || turn.speaker !== "customer");
  return actions.length > MAX_EVIDENCE_OPTIONS ? undefined : actions;
}

export function evidenceOptions(turns: StateTurn[]): Record<string, string> {
  return Object.fromEntries(turns.map((turn) => [String(turn.turn), evidenceOption(turn)]));
}

/**
 * The chosen turn, plus every other turn the judge gave at least half the top probability,
 * strongest first and at most `MAX_EVIDENCE_TURNS`; returned in turn order.
 */
export function pickEvidence(answer: ChoiceAnswer | ChoiceDistribution, turnCount: number): number[] {
  const probabilities: Record<string, number | undefined> =
    "probabilities" in answer ? answer.probabilities : {};
  const top = Math.max(answer.probability, ...Object.values(probabilities).map((value) => value ?? 0));
  const runnersUp = Object.entries(probabilities)
    .filter(([option, probability]) => option !== answer.option && (probability ?? 0) >= top / 2)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([option]) => option);
  return evidenceTurns([answer.option, ...runnersUp].map(Number), turnCount);
}

/**
 * What is stored as `evidenceTurns`: the first `MAX_EVIDENCE_TURNS` whole turn numbers that exist in
 * the conversation, given strongest first, without repeats, returned in turn order.
 */
export function evidenceTurns(turns: readonly unknown[], turnCount: number): number[] {
  const valid: number[] = [];
  for (const turn of turns) {
    if (typeof turn !== "number" || !Number.isInteger(turn) || turn < 1 || turn > turnCount) continue;
    if (!valid.includes(turn)) valid.push(turn);
  }
  return valid.slice(0, MAX_EVIDENCE_TURNS).sort((a, b) => a - b);
}
