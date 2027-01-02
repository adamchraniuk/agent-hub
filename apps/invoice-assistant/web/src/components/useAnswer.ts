import { useCallback, useEffect, useState } from "react";
import { ask, Refused } from "./api";

/** The answer to a path. The old one stays until the next one comes. Another `version` asks again. A null path asks nothing. */
export function useAnswer<Body>(path: string | null, version = 0) {
  const [state, setState] = useState<{ path?: string; version?: number; body?: Body; error?: string; missing?: boolean }>({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!path) return;
    const gone = new AbortController();
    ask<Body>(path, { signal: gone.signal }).then(
      (body) => !gone.signal.aborted && setState({ path, version, body }),
      (error: Error) => !gone.signal.aborted && setState({ path, version, error: error.message, missing: error instanceof Refused && error.status === 404 }),
    );
    return () => gone.abort();
  }, [path, version, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  /** `stale`: something has changed, and this is still the answer from before. */
  return { ...state, waiting: !!path && state.path !== path, stale: !!path && (state.path !== path || state.version !== version), again };
}
