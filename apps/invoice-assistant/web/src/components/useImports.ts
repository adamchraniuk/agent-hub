import { useEffect, useRef, useState } from "react";
import type { Imports } from "../../../shared/types";
import { useAnswer } from "./useAnswer";

const LOOK_MS = 700;

/** The imports of the Office, asked for again as long as some are at work. */
export function useImports(onAdded: () => void) {
  const { body: answer, error, again } = useAnswer<Imports>("imports");
  const [body, setBody] = useState(answer);
  if (answer && answer !== body) setBody(answer);
  const imports = body?.imports ?? [];
  const working = imports.filter(({ state }) => state === "waiting" || state === "reading").length;
  const added = body && imports.filter(({ state, known }) => state === "done" && !known).length;

  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(again, LOOK_MS);
    return () => clearTimeout(timer);
  }, [answer, error, working, again]);

  const seen = useRef(added);
  const tell = useRef(onAdded);
  useEffect(() => { tell.current = onAdded; });
  useEffect(() => {
    if (seen.current !== undefined && added !== undefined && added > seen.current) tell.current();
    seen.current = added;
  }, [added]);

  return { imports, sources: body?.sources ?? [], working, error, again, loaded: !!body };
}
