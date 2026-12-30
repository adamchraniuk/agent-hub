"use client";

import { useSay } from "language/react";
import type { MapData } from "@/lib/contract";
import { AgentFrame } from "./AgentFrame";

const PLOT = /^\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?$/;

interface Props {
  /** Address of the plots agent. Its own editor is shown here in a frame. */
  agent: string;
  /** Null while the user picks a plot on the map. */
  id: string | null;
  map?: MapData;
  version?: string;
  busy?: boolean;
  onVariant?: (index: number) => void;
  onPick?: (id: string) => void;
  /** Escape was pressed in the editor, which had nothing of its own to end. */
  onEscape?: () => void;
}

/** The editor of the plots agent with the current project of a plot. */
export function PlotFrame({ agent, id, map, version = "", busy = false, onVariant, onPick, onEscape }: Props) {
  const say = useSay();
  return (
    <AgentFrame title={say("Edytor działki", "Plot editor")} silent={say("Edytor działki nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The plot editor does not answer. Check on the page “Agents” that the agent is running.")}
      address={`${new URL(agent).origin}/?embed=1${id ? `&parcel=${encodeURIComponent(id)}` : map?.at ? `&at=${map.at.join(",")},${map.zoom}` : ""}`} version={version} busy={busy}
      onSaid={({ type, parcel, variant }) => {
        if (type === "escape") onEscape?.();
        if (type === "pick" && typeof parcel === "string" && PLOT.test(parcel)) onPick?.(parcel);
        if (type === "open" && parcel === id && Number.isInteger(variant) && (variant as number) >= 0) onVariant?.(variant as number);
      }} />
  );
}
