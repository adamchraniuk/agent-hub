import type { Say } from "language";

export const TONE = { queued: "", running: "", waiting: "warn", ok: "good", error: "bad", aborted: "warn", interrupted: "bad" } as const;
export const runWords = (say: Say) => ({
  STATUS: { queued: say("czeka w kolejce", "in the queue"), running: say("w toku", "in progress"), waiting: say("czeka na decyzję", "waits for a decision"), ok: say("gotowe", "done"), error: say("błąd", "error"), aborted: say("zatrzymane", "stopped"), interrupted: say("przerwane", "interrupted") },
  DECISION: { stay: say("zostaje", "stays"), handoff: say("przekazanie", "handed over"), clarify: say("dopytanie", "asks back"), none: say("poza zakresem", "out of scope"), self: say("odpowiada hub", "the hub answers") },
  BY: { rule: say("reguła", "rule"), model: "model", "rules-fallback": say("słowa kluczowe", "keywords") },
  MARK: { good: say("dobra", "good"), bad: say("zła", "bad") },
});
