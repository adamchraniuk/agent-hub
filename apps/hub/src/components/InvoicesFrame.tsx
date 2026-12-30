"use client";

import { useSay } from "language/react";
import { useState } from "react";
import type { InvoicesView } from "@/lib/contract";
import { AgentFrame } from "./AgentFrame";

/** Where the screen says that a result is. The hub takes the result itself from the agent. */
export interface MadeInWindow {
  kind: string;
  key: string;
}

interface Props {
  /** Address of the invoices agent. */
  agent: string;
  showing: { key: string; view: InvoicesView };
  version: string;
  busy: boolean;
  onKeep: (made: MadeInWindow) => void;
  onEscape: () => void;
}

/** The screen of the invoices agent. The next answers only change what it shows, so that the list does not load from the beginning. */
export function InvoicesFrame({ agent, showing, version, busy, onKeep, onEscape }: Props) {
  const say = useSay();
  const [address] = useState(() => `${agent.replace(/\/$/, "")}/?${new URLSearchParams({ embed: "1", ...showing.view })}`);
  return <AgentFrame title={say("Lista faktur", "List of invoices")} silent={say("Ekran faktur nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The screen of invoices does not answer. Check on the page “Agents” that the agent is running.")} address={address} showing={showing} version={version} busy={busy} onSaid={({ type, kind, key }) => { if (type === "escape") onEscape(); if (type === "artifact" && typeof kind === "string" && typeof key === "string") onKeep({ kind, key }); }} />;
}
