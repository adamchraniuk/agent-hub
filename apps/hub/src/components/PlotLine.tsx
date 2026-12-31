"use client";

import { useSay } from "language/react";
import type { HubData } from "@/lib/contract";

/** A plot in the chat and on the page of its Artifact. Without `onOpen` it is an earlier one, which has no button. */
export function PlotLine({ data, onOpen }: { data: HubData["parcel"]; onOpen?: () => void }) {
  const say = useSay();
  const numbers = data.plots && data.plots.length > 1 && data.plots.map((id) => id.split(".").at(-1)).join(" + ");
  return (
    <div className="card plot-line"><span><strong>{numbers ? `${say("Działki", "Plots")} ${numbers}` : `${say("Działka", "Plot")} ${data.parcelId}`}</strong><small>{data.area === undefined ? say("obecny projekt", "the current project") : <>{Math.round(data.area)} m² · {data.zone ?? say("bez strefy", "no zone")} · {say("warianty", "variants")}: {data.variants}{data.zoningRead && !data.zoningConfirmed ? say(" · parametry czekają na zatwierdzenie", " · the parameters wait for approval") : ""}</>}</small></span>{onOpen && <button type="button" className="main" onClick={onOpen}>{say("Otwórz działkę", "Open the plot")}</button>}</div>
  );
}
