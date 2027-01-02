import { useSay } from "language/react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { AgentId, ArtifactSaved } from "@/lib/contract";
import { api, messageOf } from "./api";
import type { MadeInWindow } from "./InvoicesFrame";

/** Saves a result from the screen of an agent, and says what came of it. */
export function useKeep(agentId: AgentId) {
  const say = useSay();
  const [kept, setKept] = useState<ArtifactSaved | "saving" | { problem: string } | null>(null);
  /** One after another, because a message may be edited and sent while the hub still saves the edit. */
  const keeping = useRef<Promise<unknown>>(Promise.resolve());
  const keep = (made: MadeInWindow) => {
    setKept("saving");
    const saving = keeping.current.then(() => api<ArtifactSaved>("/api/artifacts", { method: "POST", body: { agentId, ...made } })).then((saved) => { setKept(saved); return saved; }, (e: unknown) => { setKept({ problem: messageOf(e) }); return null; });
    keeping.current = saving;
    return saving;
  };
  const said = kept === "saving" ? <p className="quiet">{say("Zapisuję w Artefaktach…", "Saving in Artifacts…")}</p>
    : !kept ? null
    : "problem" in kept ? <p className="problem">{kept.problem}</p>
    : <p className="kept">{kept.added ? say("Zapisane w Artefaktach:", "Saved in Artifacts:") : say("Nic się nie zmieniło, więc nie ma nowej wersji:", "Nothing has changed, so there is no new version:")} <Link href={`/artifacts/${kept.id}?v=${kept.version}`}>{kept.name}</Link> · v{kept.version}</p>;
  return { keep, said, forget: () => setKept(null) };
}
