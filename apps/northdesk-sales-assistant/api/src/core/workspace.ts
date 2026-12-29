import { type Database, json, type Queries } from "database";

/**
 * One JSON snapshot that is read and written as a whole, so the rules of the memory store apply unchanged.
 * For the admin tools, where one person works at a time; a customer's chat must never write here.
 * `keep` may put a part of the snapshot into tables of its own and return the rest.
 */
export function createWorkspace<Snapshot, Store extends { snapshot(): Snapshot }>(
  db: Database,
  name: string,
  open: (saved?: Snapshot) => Store,
  keep: (snapshot: Snapshot, on: Queries) => Snapshot | Promise<Snapshot> = (snapshot) => snapshot,
) {
  const load = async (on: Queries) => {
    const row = await on.one<{ snapshot: Snapshot }>("SELECT snapshot FROM workspaces WHERE name = $1", [name]);
    return open(row?.snapshot);
  };
  return {
    read: async <Result>(work: (store: Store) => Result): Promise<Result> => work(await load(db)),
    change: <Result>(work: (store: Store, on: Queries) => Result | Promise<Result>): Promise<Result> =>
      db.together(async (on) => {
        const store = await load(on);
        const result = await work(store, on);
        const snapshot = json(await keep(store.snapshot(), on));
        await on.run("INSERT INTO workspaces (name, snapshot) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET snapshot = EXCLUDED.snapshot", [name, snapshot]);
        return result;
      }, { lock: name }),
  };
}
