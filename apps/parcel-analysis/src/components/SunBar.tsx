import { useSay } from "language/react";
import type { Moment } from "@/lib/garden/growth";
import type { ParcelCard } from "@/lib/types";
import { SUNNY, type SunLayer } from "./PlotScene";
import { TimeBar } from "./TimeBar";

interface Props {
  card: ParcelCard;
  moment: Moment;
  layer: SunLayer;
  onMoment: (m: Moment) => void;
  onLayer: (layer: SunLayer) => void;
}

export function SunBar({ card, moment, layer, onMoment, onLayer }: Props) {
  const say = useSay();
  return (
    <TimeBar card={card} moment={moment} onChange={onMoment}>
      <label className="f">{say("Warstwa słońca", "Sun layer")}
        <select value={layer} onChange={(e) => onLayer(e.target.value as SunLayer)}>
          <option value="shadow">{say("Cień o tej godzinie", "Shadow at this hour")}</option><option value="hours">{say("Godziny słońca w dniu", "Hours of sun in a day")}</option><option value="none">{say("Bez słońca", "No sun")}</option>
        </select>
      </label>
      {layer === "hours" && <small className="sun-key">{([["sun", say("6 h i więcej", "6 h or more")], ["half", "3–6 h"], ["shade", say("poniżej 3 h", "under 3 h")]] as const).map(([k, t]) => <span key={k}><i style={{ background: SUNNY[k] }} />{t}</span>)}</small>}
    </TimeBar>
  );
}
