import { AsyncLocalStorage } from "node:async_hooks";

const current = new AsyncLocalStorage<string>();
/** Everything that one request saves or reads belongs to one person, also while its answer is still being streamed. */
export const asPerson = <T>(id: string, work: () => T): T => current.run(id, work);
export function owner(): string {
  const id = current.getStore();
  if (!id) throw new Error("A project was opened outside of a request, so nobody owns it.");
  return id;
}
