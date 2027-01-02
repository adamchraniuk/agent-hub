"use client";

import "../admin.css";
import { localeOf, type Say } from "language";
import { useLanguage, useSay } from "language/react";
import { useApi } from "@/components/api";
import { useWho } from "@/components/Who";
import type { AgentStatus } from "@/lib/contract";

interface Row extends AgentStatus {
  id: string;
  name: string;
  url: string;
  examples: string[];
}

const stateOf = (a: Row, say: Say) => (!a.up ? ["bad", say("nie odpowiada", "does not answer")] : a.modelReady ? ["good", say("działa", "works")] : ["warn", say("bez modelu", "no model")]);

export default function AgentsPage() {
  const say = useSay();
  const { may } = useWho();
  const { data, at, error, reload } = useApi<{ router: string; agents: Row[] }>("/api/agents");
  const works = (a: Row) => a.up && a.modelReady;
  const agents = data?.agents.toSorted((a, b) => Number(works(a)) - Number(works(b))) ?? [];
  const ready = agents.filter(works).length;
  const clock = new Date(at).toLocaleTimeString(localeOf(useLanguage()));
  return (
    <main className="stack report">
      <header><h1>{say("Agenci", "Agents")}</h1><button type="button" onClick={reload}>{say("Sprawdź teraz", "Check now")}</button></header>
      {error && <p className="problem">{error}</p>}
      <div role="status">
        <p className={`answer ${data && !error && ready < agents.length ? "bad" : ""}`}>{error ? say("Nie wiadomo, kto działa", "It is not known who works") : data ? say(`Działa ${ready} z ${agents.length} agentów`, `${ready} of ${agents.length} agents work`) : say("Pytam agentów o stan…", "Asking the agents how they are…")}</p>
        {data && <p className="quiet">{error ? say(`Ostatnia odpowiedź przyszła o ${clock}.`, `The last answer came at ${clock}.`) : say(`Sprawdzone o ${clock}.`, `Checked at ${clock}.`)}</p>}
      </div>
      <div className="team">{agents.map((a) => {
        const [tone, state] = stateOf(a, say);
        return (
          <section key={a.id} aria-label={a.name}>
            <h2>{a.name}: <span className={`state ${error ? "" : tone}`}>{error && say("ostatnio ", "last time ")}{state}</span></h2>
            {a.message && <p>{a.message}</p>}
            {a.examples.length > 0 && <ul aria-label={say("Przykłady", "Examples")}>{a.examples.map((e) => <li key={e}>{say("„", "“")}{e}”</li>)}</ul>}
            {a.id === "parcel" && may("admin") && <p><a className="tap" href={`${a.url.replace(/\/$/, "")}/species`}>{say("Gatunki roślin: lista, wygląd i podgląd 3D", "Plant species: list, looks and 3D preview")}</a></p>}
            <details><summary>{say("Adres i model", "Address and model")}</summary><dl className="facts"><dt>{say("Projekt", "Project")}</dt><dd><code>{a.id}</code></dd><dt>{say("Adres", "Address")}</dt><dd><code>{a.url}</code></dd><dt>Model</dt><dd>{a.model ? <code>{a.model}</code> : say("agent go nie podaje", "the agent does not tell it")}</dd></dl></details>
          </section>
        );
      })}</div>
      {data && <p className="quiet">{say("Kto wybiera agenta:", "Who chooses the agent:")} <code>{data.router}</code></p>}
    </main>
  );
}
