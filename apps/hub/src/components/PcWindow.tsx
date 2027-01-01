"use client";

import { useSay } from "language/react";
import { drawnOf, type Taken } from "pc-drawing";
import { PcSheet } from "pc-drawing/react";
import { type ReactNode, useState } from "react";
import type { PcBuildsData } from "@/lib/contract";
import { api } from "./api";
import { chosenOf, toneOf } from "./PcCard";
import { PcCompare } from "./PcCompare";

interface Props {
  /** Another card with builds has another one. */
  id: string;
  data: PcBuildsData;
  chosen?: string;
  /** Only for the last builds of a conversation, because the agent changes those. */
  onChoose?: (name: string) => void;
  onTake?: (taken: Taken & { label: string }) => Promise<unknown>;
  busy?: boolean;
  instead?: ReactNode;
}

/** The drawing of one build with the trial of another budget, or all builds side by side. */
export function PcWindow({ id, data, chosen, onChoose, onTake, busy, instead }: Props) {
  const say = useSay();
  const [picked, setPicked] = useState<string>();
  const [comparing, setComparing] = useState(false);
  const builds = data.cards ?? [];
  const name = chosenOf(data, onChoose ? chosen : picked);
  const build = builds.find((one) => one.name === name);
  if (!build || !builds.every(({ lines }) => drawnOf(lines))) return <PcCompare data={data} chosen={chosen} onChoose={onChoose} />;
  const many = builds.length > 1;
  const draw = (one: string) => { setComparing(false); (onChoose ?? setPicked)(one); };
  return (
    <div className="pc-window">
      {many && (
        <div className="pc-views" role="group" aria-label={say("Co widać", "What is shown")}>
          {builds.map((one) => <button type="button" key={one.name} aria-pressed={!comparing && one.name === name} onClick={() => draw(one.name)}>{one.name}<small>{one.total}</small></button>)}
          <button type="button" aria-pressed={comparing} onClick={() => setComparing(true)}>{say("Porównanie", "Comparison")}<small>{say("obok siebie", "side by side")}</small></button>
        </div>
      )}
      {comparing ? <div className="pc-both"><PcCompare data={data} chosen={chosen} onChoose={onChoose} /></div> : (
        <PcSheet id={`${id} ${name}`} card={build} busy={busy} instead={instead}
          load={data.proposals?.length ? () => api("/api/budgets", { method: "POST", body: { last: data, name } }) : undefined}
          onTake={onTake}>
            <h3>{build.name}</h3>
            <p>{[build.total, build.budget].filter(Boolean).join(", ")}</p>
            <p className={toneOf(build)}>{build.verdict}</p>
            {build.checks.length > 0 && <ul className="checks">{build.checks.map(({ title, detail }) => <li key={title}><b>{title}.</b> {detail}</li>)}</ul>}
        </PcSheet>
      )}
    </div>
  );
}
