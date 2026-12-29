export const STATUS = { queued: "czeka w kolejce", running: "w toku", waiting: "czeka na Ciebie", ok: "gotowe", error: "błąd", aborted: "zatrzymane", interrupted: "przerwane" } as const;
export const DECISION = { stay: "zostaje", handoff: "przekazanie", clarify: "dopytanie", none: "poza zakresem", self: "odpowiada hub" } as const;
export const BY = { rule: "reguła", model: "model", "rules-fallback": "słowa kluczowe" } as const;
export const TONE = { queued: "", running: "", waiting: "warn", ok: "good", error: "bad", aborted: "warn", interrupted: "bad" } as const;
export const MARK = { good: "dobra", bad: "zła" } as const;
