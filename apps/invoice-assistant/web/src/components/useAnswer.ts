import { useCallback, useEffect, useState } from "react";
import { ask } from "./api";

/** The answer to a path. The old one stays until the next one comes. */
export function useAnswer<Body>(path: string) {
  const [state, setState] = useState<{ path?: string; body?: Body; error?: string }>({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    const gone = new AbortController();
    ask<Body>(path, { signal: gone.signal }).then(
      (body) => !gone.signal.aborted && setState({ path, body }),
      (error: Error) => !gone.signal.aborted && setState({ path, error: error.message }),
    );
    return () => gone.abort();
  }, [path, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  return { ...state, waiting: state.path !== path, again };
}
