import { say } from "language";

export class LineFull extends Error {}

/** Lets a few works run at a time, for one name and in all. The others wait in the order in which they came. */
export function line(ofOne: number, ofAll: number, mostWaiting: number) {
  const running = new Map<string, number>();
  const waiting: { name: string; go: () => void }[] = [];
  const all = () => [...running.values()].reduce((a, b) => a + b, 0);
  const free = (name: string) => (running.get(name) ?? 0) < ofOne && all() < ofAll;
  const take = (name: string) => running.set(name, (running.get(name) ?? 0) + 1);
  return async <T>(name: string, work: () => Promise<T>): Promise<T> => {
    if (free(name)) take(name);
    else {
      if (waiting.length >= mostWaiting) throw new LineFull(say("zbyt wiele osób pobiera teraz rysunki planów, spróbuj za chwilę", "too many people are loading drawings of plans now, try again in a moment"));
      await new Promise<void>((go) => waiting.push({ name, go }));
    }
    try {
      return await work();
    } finally {
      const left = running.get(name)! - 1;
      if (left) running.set(name, left);
      else running.delete(name);
      for (let i = waiting.findIndex((w) => free(w.name)); i >= 0; i = waiting.findIndex((w) => free(w.name))) {
        const [next] = waiting.splice(i, 1);
        take(next!.name);
        next!.go();
      }
    }
  };
}
