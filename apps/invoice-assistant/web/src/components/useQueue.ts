import { useEffect, useRef, useState } from "react";
import type { Case } from "../../../shared/cases";

/** Where the person is in the queue. It lives above the tabs, so that a look at the list does not lose the place. */
export function useQueue(cases: Case[] | null, scope: string) {
  const [at, setAt] = useState<{ scope: string; key: string | null; index: number }>({ scope, key: null, index: 0 });
  const settled = useRef(new Set<string>());
  const seen = useRef({ scope, keys: new Set<string>(), before: new Set<string>() });
  if (seen.current.scope !== scope) seen.current = { scope, keys: new Set(), before: new Set() };
  const now = at.scope === scope ? at : { scope, key: null, index: 0 };
  const list = cases ?? [];
  for (const { key } of list) seen.current.keys.add(key);

  const found = list.findIndex(({ key }) => key === now.key);
  const index = found >= 0 ? found : list.length ? now.index % list.length : 0;
  const current = list[index];
  useEffect(() => { if (current && (now.key !== current.key || now.index !== index)) setAt((last) => (last === at ? { scope, key: current.key, index } : last)); }, [scope, current?.key, index]);

  // A decision taken back brings its matter to the person again.
  useEffect(() => {
    if (!cases) return;
    const { before, keys } = seen.current;
    const back = before.size ? cases.find(({ key }) => !before.has(key) && settled.current.has(key)) : undefined;
    for (const key of keys) if (!cases.some((one) => one.key === key)) settled.current.add(key);
    for (const { key } of cases) settled.current.delete(key);
    seen.current.before = new Set(cases.map(({ key }) => key));
    if (back) setAt({ scope, key: back.key, index: cases.indexOf(back) });
  }, [cases, scope]);

  const total = seen.current.keys.size;
  return {
    current,
    /** Of those settled since the person came. */
    done: total - list.length,
    index,
    total,
    left: list.length,
    /** At a matter, or at the one with this Finding. */
    begin: (id: string) => { const index = list.findIndex(({ key, open }) => key === id || open.some((one) => one.id === id)); if (index >= 0) setAt({ scope, key: list[index]!.key, index }); },
    later: () => { const next = list[(index + 1) % list.length]; if (next) setAt({ scope, key: next.key, index: (index + 1) % list.length }); },
  };
}
