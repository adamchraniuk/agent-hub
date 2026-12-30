"use client";

import { useSay } from "language/react";
import { useApi } from "@/components/api";
import { useWho } from "@/components/Who";
import type { Say } from "language";
import type { AgentStatus } from "@/lib/contract";

interface Row extends AgentStatus {
  id: string;
  name: string;
  url: string;
  examples: string[];
}

const stateOf = (a: Row, say: Say) => (!a.up ? ["bad", say("nie działa", "not running")] : a.modelReady ? ["good", say("działa", "running")] : ["warn", say("bez modelu", "no model")]);

export default function AgentsPage() {
  const say = useSay();
  const { may } = useWho();
  const { data, error, reload } = useApi<{ router: string; agents: Row[] }>("/api/agents");
  return (
    <main className="stack">
      <header className="split"><h1>{say("Agenci", "Agents")}</h1><div className="tools">{data && <span className="quiet">Router: <code>{data.router}</code></span>}<button type="button" onClick={reload}>{say("Odśwież", "Refresh")}</button></div></header>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Pytam agentów o stan…", "Asking the agents how they are…")}</p>}
      <div className="agents">{data?.agents.map((a) => {
        const [tone, state] = stateOf(a, say);
        return (
          <section key={a.id} className={`panel agent-${a.id}`} aria-label={a.name}>
            <header><span className="avatar" aria-hidden="true">{a.name[0]}</span><strong>{a.name}</strong><span className={`flag ${tone}`}>{state}</span></header>
            {a.message && <p className="quiet">{a.message}</p>}
            <dl className="facts"><dt>{say("Projekt", "Project")}</dt><dd><code>{a.id}</code></dd><dt>{say("Adres", "Address")}</dt><dd><code>{a.url}</code></dd>{a.model && <><dt>Model</dt><dd><code>{a.model}</code></dd></>}</dl>
            {a.examples.length > 0 && <><h3>{say("Przykłady", "Examples")}</h3><ul className="plain">{a.examples.map((e) => <li key={e}>{say("„", "“")}{e}”</li>)}</ul></>}
            {a.id === "parcel" && may("admin") && <p><a href={`${a.url.replace(/\/$/, "")}/species`}>{say("Gatunki roślin: lista, wygląd i podgląd 3D", "Plant species: list, looks and 3D preview")}</a></p>}
          </section>
        );
      })}</div>
    </main>
  );
}
