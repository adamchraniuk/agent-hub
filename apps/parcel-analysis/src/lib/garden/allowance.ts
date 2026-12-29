const DAY_MS = 86_400_000;

/** Counts paid work per person and day. Failed work is given back. Stopped work counts, because the provider may have done it. */
export function allowance(limit: () => number, clock = Date.now) {
  const made = new Map<string, { at: number }[]>();
  return {
    async spend<T>(person: string, stop: AbortSignal, work: () => Promise<T>): Promise<{ value: T } | null> {
      const now = clock();
      const recent = (made.get(person) ?? []).filter(({ at }) => now - at < DAY_MS);
      if (recent.length >= limit()) return null;
      const mine = { at: now };
      made.set(person, [...recent, mine]);
      try {
        return { value: await work() };
      } catch (error) {
        if (!stop.aborted) made.set(person, made.get(person)!.filter((m) => m !== mine));
        throw error;
      }
    },
  };
}
