import { useSay } from "language/react";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { showSpecies, type Species } from "@/lib/garden/catalogue";
import { api, type AppState } from "./api";

/** An admin may hide or change a Species while somebody has it in hand. */
const LOOK_AGAIN_MS = 5000;

export function useArmed(loaded: boolean, setApp: Dispatch<SetStateAction<AppState | null>>, onNotice: (text: string) => void) {
  const say = useSay();
  const [armed, setArmed] = useState<Species | null>(null);
  const latest = useRef({ armed, say, onNotice });
  latest.current = { armed, say, onNotice };
  useEffect(() => {
    if (!loaded) return;
    let open = true;
    const look = () => void api.species().then(({ species }) => {
      if (!open) return;
      showSpecies(species);
      setApp((a) => a && (JSON.stringify(a.species) === JSON.stringify(species) ? a : { ...a, species }));
      const { armed: held, say: words, onNotice: tell } = latest.current;
      if (!held) return;
      const now = species.find((s) => s.id === held.id);
      if (now && !now.hidden) return JSON.stringify(now) === JSON.stringify(held) ? undefined : setArmed(now);
      setArmed(null);
      tell(words(`Administrator właśnie ukrył gatunek „${held.name.pl}”. Wybierz inny.`, `An admin has just hidden the species “${held.name.en}”. Choose another one.`));
    }).catch(() => {});
    window.addEventListener("focus", look);
    if (armed) look();
    const timer = armed ? setInterval(look, LOOK_AGAIN_MS) : undefined;
    return () => { open = false; window.removeEventListener("focus", look); clearInterval(timer); };
  }, [loaded, armed?.id, setApp]);
  return [armed, setArmed] as const;
}
