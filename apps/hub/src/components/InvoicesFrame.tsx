"use client";

import { useSay } from "language/react";
import { useRef, useState } from "react";
import type { ArtifactCompared, ArtifactSaved, InvoicesView } from "@/lib/contract";
import type { AppView } from "@/lib/apps";
import { AgentFrame } from "./AgentFrame";
import { api } from "./api";

/** Where the screen says that a result is. The hub takes the result itself from the agent. */
export interface MadeInWindow {
  kind: string;
  key: string;
}

const MAX_QUESTION = 500;

interface Props {
  /** Address of the invoices agent. */
  agent: string;
  showing: { key: string; view: InvoicesView | (AppView & { tab?: string }) };
  version: string;
  busy: boolean;
  /** Null when it was not saved. */
  onKeep: (made: MadeInWindow) => Promise<ArtifactSaved | null>;
  /** A question from a button on the screen. False when it was not sent. */
  onAsk: (text: string) => Promise<boolean>;
  onEscape: () => void;
  /** Something on the screen may have changed what waits for the person. */
  onChanged?: () => void;
  /** The screen is the page of an app, so the column of the hub has its places and the hub has its address. */
  inApp?: boolean;
  /** The person went to another place in the screen of an app. */
  onPlace?: (said: Record<string, unknown>) => void;
}

/** The screen of the invoices agent. The next answers only change what it shows, so that the list does not load from the beginning. */
export function InvoicesFrame({ agent, showing, version, busy, onKeep, onAsk, onEscape, onChanged, inApp, onPlace }: Props) {
  const say = useSay();
  const [address] = useState(() => `${agent.replace(/\/$/, "")}/?${new URLSearchParams({ embed: inApp ? "app" : "1", ...showing.view })}`);
  const [kept, setKept] = useState<MadeInWindow & ArtifactCompared>();
  const [refused, setRefused] = useState(0);
  /** Only the last answer counts, because a comparison may come after a save. */
  const turn = useRef(0);
  const settle = async (made: MadeInWindow, work: Promise<ArtifactCompared | null>) => {
    const own = ++turn.current;
    const found = await work.catch(() => null);
    if (found && own === turn.current) setKept({ ...made, version: found.version, same: found.same });
  };
  const heard = ({ type, ...said }: Record<string, unknown>) => {
    const { kind, key, text } = said;
    if (type === "place") onPlace?.(said);
    if (type === "escape") onEscape();
    if (type === "changed") onChanged?.();
    if (type === "ask" && typeof text === "string" && text.trim()) void onAsk(text.slice(0, MAX_QUESTION)).then((sent) => { if (!sent) setRefused((n) => n + 1); });
    if (typeof kind !== "string" || typeof key !== "string") return;
    const made = { kind, key };
    if (type === "artifact") void settle(made, onKeep(made).then((saved) => saved && { version: saved.version, same: true }));
    if (type === "compare") void settle(made, api<ArtifactCompared>("/api/artifacts/compare", { method: "POST", body: { agentId: "invoices", ...made } }));
  };
  return <AgentFrame title={say("Lista faktur", "List of invoices")} silent={say("Ekran faktur nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The screen of invoices does not answer. Check on the page “Agents” that the agent is running.")} address={address} showing={showing} version={version} busy={busy} kept={kept} refused={refused} onSaid={heard} />;
}
