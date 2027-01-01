"use client";

import { useSay } from "language/react";
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { numbersOf, PARTS, type PcCard, type PcLine, type Taken, type Trial, type TrialBuild, type TrialStep } from "./index";
import { PcDrawing } from "./PcDrawing";

export { PcDrawing } from "./PcDrawing";

interface ListProps {
  card: Pick<PcCard, "total" | "lines">;
  own: PcLine[];
  changed: string[];
  numbers: Map<string, number>;
}

/** The parts under the numbers of the drawing, with the old part crossed out where it changed. */
function PcParts({ card, own, changed, numbers }: ListProps) {
  const say = useSay();
  const find = (lines: PcLine[], part: string) => lines.find((line) => line.part === part);
  const rows = PARTS.flatMap((part) => {
    const [now, before] = [find(card.lines, part), find(own, part)];
    return now || (before && changed.includes(part)) ? [{ part, now, before, fresh: changed.includes(part) }] : [];
  });
  return (
    <ol className="pc-parts" aria-label={say("Lista części", "List of parts")}>
      {rows.map(({ part, now, before, fresh }) => (
        <li key={part} className={fresh ? "new" : undefined} data-testid={`part-${part}`}>
          <b className="no" aria-label={`${say("Numer", "Number")} ${numbers.get(part)}`}>{numbers.get(part)}</b>
          <span><small>{(now ?? before)!.kind}{fresh && <em>{say("zmiana", "changed")}</em>}</small>
            <strong>{now?.name ?? (part === "cooler" ? say("Z zestawu procesora", "The one that comes with the processor") : say("Bez tej części", "Without this part"))}</strong>
            {fresh && before && <del>{before.name}</del>}
            {!fresh && now?.reason && <small>{now.reason}</small>}</span>
          <span className="money">{now?.price}{fresh && before && <del>{before.price}</del>}</span>
        </li>
      ))}
      <li className="total"><span>{say("Razem, ceny szacunkowe", "Total, estimated prices")}</span><span className="money">{card.total}</span></li>
    </ol>
  );
}

const Changes = ({ build: { gains, losses }, children }: { build: TrialBuild; children?: ReactNode }) => {
  const say = useSay();
  const list = (title: string, lines: string[], name: string) => lines.length > 0 && <div className={name}><b>{title}</b><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></div>;
  return <>{list(say("Zyskujesz", "You gain"), gains, "gains")}{list(say("Tracisz", "You lose"), losses, "losses")}{children}</>;
};

interface Props {
  card: PcCard;
  /** Asks the agent once for the builds for other budgets. Missing when there is nobody to ask. */
  load?: (signal: AbortSignal) => Promise<Trial>;
  /** Missing when this build can only be looked at. */
  onTake?: (taken: Taken & { label: string }) => Promise<unknown> | void;
  busy?: boolean;
  /** What to do to take a build, when it cannot be taken here. */
  instead?: ReactNode;
  /** What the agent said about the build that is there now. */
  children?: ReactNode;
}

/** The drawing of one build, and beside it what another budget would change. Give it a `key` of the build: a new one begins anew. */
export function PcSheet({ card, load, onTake, busy, instead, children }: Props) {
  const say = useSay();
  const id = useId();
  const [trial, setTrial] = useState<Trial | null>(null);
  const [problem, setProblem] = useState("");
  const [asked, setAsked] = useState(0);
  const [at, setAt] = useState(0);
  const [taking, setTaking] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  const loading = useRef(load);
  loading.current = load;
  const may = !!load;
  useEffect(() => {
    if (!may) return;
    const stop = new AbortController();
    setProblem("");
    loading.current!(stop.signal).then((found) => { setTrial(found); setAt(found.start); }, (error: unknown) => { if (!stop.signal.aborted) setProblem(error instanceof Error ? error.message : String(error)); });
    return () => stop.abort();
  }, [may, asked]);

  const step: TrialStep | undefined = trial?.steps[at];
  const tried = trial && step?.build !== null && step?.build !== undefined && at !== trial.start ? trial.builds[step.build]! : null;
  const now = tried ?? card;
  const changed = tried?.changed ?? [];
  const numbers = numbersOf(card.lines, ...(trial?.builds.map(({ lines }) => lines) ?? []));
  const back = () => { setAt(trial!.start); slider.current?.focus(); };
  const take = async () => {
    setTaking(true);
    await onTake!({ name: trial!.name, budget: step!.budget, seen: tried!.seen, label: step!.label });
    setTaking(false);
  };
  const last = trial ? trial.steps.length - 1 : 0;
  const own = trial?.steps[trial.start];
  const aside = at !== trial?.start;

  return (
    <div className="pc-sheet">
      <div className="pc-in">
        <figure className={`pc-paper ${step && step.build === null ? "none" : ""}`}><PcDrawing lines={now.lines} numbers={numbers} changed={changed} /></figure>
        {may && (
          <div className="pc-if">
            <label htmlFor={id}>{say("A gdyby budżet był", "What if the budget were")}</label>
            <output htmlFor={id}>{step?.label ?? "…"}</output>
            <div className="pc-track" style={{ "--own": trial && last ? trial.start / last : 0 } as CSSProperties}>
              <input id={id} ref={slider} type="range" min={0} max={last} step={1} value={at} disabled={!trial || taking} aria-valuetext={step && `${step.label}. ${step.title} ${step.detail}`} onChange={(e) => setAt(Number(e.target.value))} />
              {own && <small aria-hidden="true">{say("teraz", "now")} {own.label}</small>}
            </div>
          </div>
        )}
        <div className="pc-side">
          {may && (
            <section className="pc-note" aria-label={say("Co się zmienia", "What changes")}>
              {problem ? <><p>{problem}</p><button type="button" onClick={() => setAsked(asked + 1)}>{say("Spróbuj ponownie", "Try again")}</button></>
                : !step ? <p role="status">{say("Liczę zestawy dla innych kwot…", "Counting builds for other amounts…")}</p>
                : <><h3>{step.title}</h3>{tried && <Changes build={tried} />}{step.detail && <p>{step.detail}</p>}{tried && <p className={tried.ok ? "ok" : "bad"}>{tried.verdict}</p>}</>}
              {aside && trial && <div className="row">
                {step?.offered && (onTake ? <button type="button" className="main" disabled={busy || taking} onClick={() => void take()}>{taking ? say("Zapisuję…", "Saving…") : say(`Weź budżet ${step.label}`, `Take the budget of ${step.label}`)}</button> : instead)}
                <button type="button" className="txt" disabled={taking} onClick={back}>{say(`Wróć do ${own!.label}`, `Back to ${own!.label}`)}</button>
              </div>}
            </section>
          )}
          {!tried && children}
          <PcParts card={now} own={card.lines} changed={changed} numbers={numbers} />
        </div>
      </div>
    </div>
  );
}
