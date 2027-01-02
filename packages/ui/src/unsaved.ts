/** `true` when the page itself keeps the text, so it is lost only together with the page. */
const held = new Map<symbol, boolean>();
const watchers = new Set<() => void>();
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

function changed() {
  if (held.size) addEventListener("beforeunload", warn);
  else removeEventListener("beforeunload", warn);
  for (const watcher of watchers) watcher();
}

/** Something typed is not saved yet: the browser asks before it closes the page. Returns the way to say that it is not so any more. */
export function holdUnsaved(kept = false): () => void {
  const own = Symbol();
  held.set(own, kept);
  changed();
  return () => { if (held.delete(own)) changed(); };
}

export const isUnsaved = () => held.size > 0;
/** Something would go away with a move to another view of the same page. */
export const isLostInPage = () => [...held.values()].includes(false);

/** Something would go away only together with the part of the page that keeps it. */
export const isKeptInPage = () => [...held.values()].includes(true);

export function watchUnsaved(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}
