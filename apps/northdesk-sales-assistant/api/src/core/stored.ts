/** The same methods, answered later: by the database, or by a store in memory. */
export type Stored<Store> = {
  [Name in keyof Store]: Store[Name] extends (...args: infer Args) => infer Result ? (...args: Args) => Promise<Result> : never;
};

export function stored<Store extends object>(store: Store): Stored<Store> {
  return Object.fromEntries(
    Object.entries(store).map(([name, method]) => [name, async (...args: unknown[]) => method(...args)]),
  ) as Stored<Store>;
}
