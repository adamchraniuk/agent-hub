"use client";

import { useSay } from "language/react";
import { useRef, useState } from "react";
import { type MapData, PLOT_ID } from "@/lib/contract";
import { AgentFrame } from "./AgentFrame";

/** Dragging an element saves it many times. */
export const SETTLED_MS = 1000;

interface Props {
  /** Address of the plots agent. Its own editor is shown here in a frame. */
  agent: string;
  /** Null while the user picks a plot on the map. */
  id: string | null;
  map?: MapData;
  /** The variant to begin with. Another one does not load the editor again. */
  variant?: number;
  version?: string;
  busy?: boolean;
  onVariant?: (index: number) => void;
  onPick?: (id: string) => void;
  /** A project was saved in the editor, so something else may wait for the person. */
  onChanged?: () => void;
  /** Escape was pressed in the editor, which had nothing of its own to end. */
  onEscape?: () => void;
}

/** The editor of the plots agent with the current project of a plot. */
export function PlotFrame({ agent, id, map, variant: first, version = "", busy = false, onVariant, onPick, onChanged, onEscape }: Props) {
  const say = useSay();
  const [begins] = useState(first);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <AgentFrame title={say("Edytor działki", "Plot editor")} silent={say("Edytor działki nie odpowiada. Sprawdź na stronie „Agenci”, czy agent działa.", "The plot editor does not answer. Check on the page “Agents” that the agent is running.")}
      address={`${new URL(agent).origin}/?embed=1${id ? `&parcel=${encodeURIComponent(id)}${begins === undefined ? "" : `&variant=${begins}`}` : map?.at ? `&at=${map.at.join(",")},${map.zoom}` : ""}`} version={version} busy={busy}
      onSaid={({ type, parcel, variant }) => {
        if (type === "escape") onEscape?.();
        if (type === "changed") {
          clearTimeout(settling.current);
          settling.current = setTimeout(() => onChanged?.(), SETTLED_MS);
        }
        if (type === "pick" && typeof parcel === "string" && PLOT_ID.test(parcel)) onPick?.(parcel);
        if (type === "open" && parcel === id && Number.isInteger(variant) && (variant as number) >= 0) onVariant?.(variant as number);
      }} />
  );
}
