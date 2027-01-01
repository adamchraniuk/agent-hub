import { normalizeEmail } from "../backoffice/identity.ts";
import { MESSAGES, Refusal } from "../backoffice/refusal.ts";

export const MAX_WRONG_EMAILS = 10;
const WINDOW_MS = 60 * 60 * 1000;

export type ProofAttempts = {
  /** Refuses whoever has tried too many e-mails, also when this one is right: anything else would tell them so. */
  check(): void;
  wrong(email: string): void;
};

/** Counts the different e-mails that one login gave as proof and that matched no account. The same one again is not a guess. */
export function createProofAttempts(now: () => Date): (person: string) => ProofAttempts {
  const people = new Map<string, Map<string, number>>();
  const recent = (person: string) => {
    const since = now().getTime() - WINDOW_MS;
    const tried = people.get(person);
    for (const [email, at] of tried ?? []) if (at <= since) tried!.delete(email);
    if (tried?.size === 0) people.delete(person);
    return people.get(person);
  };
  return (person) => ({
    check() {
      if ((recent(person)?.size ?? 0) >= MAX_WRONG_EMAILS) throw new Refusal("proof_required", MESSAGES.tooManyProofs);
    },
    wrong(given) {
      const email = normalizeEmail(given);
      if (!email.includes("@")) return;
      for (const other of people.keys()) recent(other);
      people.set(person, (people.get(person) ?? new Map<string, number>()).set(email, now().getTime()));
    },
  });
}
