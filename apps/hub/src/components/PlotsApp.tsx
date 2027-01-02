"use client";

import { useSay } from "language/react";
import { useRef, useState } from "react";
import { AgentApp, type AppScreen } from "./AgentApp";
import { AgentFrame } from "./AgentFrame";
import { SETTLED_MS } from "./PlotFrame";

const MAX_TITLE = 200;

function PlotsFrame({ agent, showing, version, busy, onPlace, onChanged, onOpened }: AppScreen & { agent: string }) {
  const say = useSay();
  const [address] = useState(() => `${new URL(agent).origin}/?${new URLSearchParams({ embed: "app", ...showing.view })}`);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <AgentFrame title={say("Działki", "Plots")} silent={say("Ekran działek nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The screen of the plots does not answer. Check on the page “Agents” that the agent is running.")} address={address} showing={showing} version={version} busy={busy}
      onSaid={({ type, ...said }) => {
        if (type === "place") onPlace(said);
        if (type === "open" && typeof said.parcel === "string" && typeof said.title === "string" && said.title) onOpened({ id: said.parcel, title: said.title.slice(0, MAX_TITLE) });
        if (type !== "changed") return;
        clearTimeout(settling.current);
        settling.current = setTimeout(onChanged, SETTLED_MS);
      }} />
  );
}

export function PlotsApp({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  return <AgentApp app="plots" parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} screen={(given) => <PlotsFrame agent={parcelAgent} {...given} />} />;
}
