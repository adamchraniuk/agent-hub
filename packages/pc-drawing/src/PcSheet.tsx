"use client";

import { useSay } from "language/react";
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { numberOf, PARTS, type PcCard, type PcCheck, type PcLine, type Taken, type Trial, type TrialBuild, type TrialStep } from "./index";
import { PcDrawing } from "./PcDrawing";

export { PcDrawing } from "./PcDrawing";

const SAY_AFTER_MS = 700;

interface ListProps {
  card: Pick<PcCard, "total" | "lines">;
  own: PcLine[];
  changed: string[];
  /** It costs more than the chosen budget, so it is only what the person has now. */
  beyond?: boolean;
}

/** The parts under the numbers of the drawing, with the old part crossed out where it changed. */
function PcParts({ card, own, changed, beyond }: ListProps) {
  const say = useSay();
  const find = (lines: PcLine[], part: string) => lines.find((line) => line.part === part);
  const rows = PARTS.flatMap((part) => {
    const [now, before] = [find(card.lines, part), find(own, part)];
    return now || (before && changed.includes(part)) ? [{ part, now, before, fresh: changed.includes(part) }] : [];
  });
  return (
    <div className={`pc-list ${beyond ? "none" : ""}`}>
      {beyond && <NowTitle />}
      <ol className="pc-parts" aria-label={say("Lista części", "List of parts")}>
        {rows.map(({ part, now, before, fresh }) => (
          <li key={part} className={fresh ? "new" : undefined} data-testid={`part-${part}`}>
            <b className="no" aria-label={`${say("Numer", "Number")} ${numberOf(part)}`}>{numberOf(part)}</b>
            <span><small>{(now ?? before)!.kind}{fresh && <em>{say("zmiana", "changed")}</em>}</small>
              <strong>{now?.name ?? (part === "cooler" ? say("Z zestawu procesora", "The one that comes with the processor") : say("Bez tej części", "Without this part"))}</strong>
              {fresh && before && <del>{before.name}</del>}
              {!fresh && now?.reason && <small>{now.reason}</small>}</span>
            <span className="money">{now?.price}{fresh && before && <del>{before.price}</del>}</span>
          </li>
        ))}
        <li className="total"><span>{say("Razem, ceny szacunkowe", "Total, estimated prices")}</span><span className="money">{card.total}</span></li>
      </ol>
    </div>
  );
}

const NowTitle = () => {
  const say = useSay();
  return <h3 className="pc-now">{say("Twój zestaw teraz, nie na tę kwotę", "Your build now, not for this amount")}</h3>;
};

export const PcChecks = ({ checks }: { checks: PcCheck[] }) => checks.length > 0 && <ul className="checks">{checks.map(({ title, detail }) => <li key={title}><b>{title}.</b> {detail}</li>)}</ul>;

const Changes = ({ build: { gains, losses }, children }: { build: TrialBuild; children?: ReactNode }) => {
  const say = useSay();
  const list = (title: string, lines: string[], name: string) => lines.length > 0 && <div className={name}><b>{title}</b><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></div>;
  return <>{list(say("Zyskujesz", "You gain"), gains, "gains")}{list(say("Tracisz", "You lose"), losses, "losses")}{children}</>;
};

/** For the message of the person. */
interface Words {
  label: string;
  /** The budget stays as it is. */
  better: boolean;
}

interface Props {
  /** Another build, or one that has changed, has another one. The trial then begins anew. */
  id: string;
  card: PcCard;
  /** Asks the agent once for the builds for other budgets. Missing when there is nobody to ask. */
  load?: (signal: AbortSignal) => Promise<Trial>;
  /** Missing when this build can only be looked at. */
  onTake?: (taken: Taken & Words) => Promise<unknown> | void;
  busy?: boolean;
  /** What to do to take a build, when it cannot be taken here. */
  instead?: ReactNode;
  /** About the person's own build, as it is now. */
  children?: ReactNode;
  /** In place of the list of the person's own build, for example with its parts to change. It stays in the page during a trial, with the work in it. */
  own?: ReactNode;
}

/** The drawing of one build, and beside it what another budget would change. */
export function PcSheet({ id: of, card, load, onTake, busy, instead, children, own: ownParts }: Props) {
  const say = useSay();
  const id = useId();
  const [found, setFound] = useState<{ of: string; trial: Trial; at: number; better?: boolean } | null>(null);
  const [failed, setFailed] = useState<{ of: string; why: string } | null>(null);
  const [asked, setAsked] = useState(0);
  const trial = found?.of === of ? found.trial : null;
  const at = trial ? found!.at : 0;
  const better = found?.of === of && found.better ? found.trial.better : null;
  const problem = failed?.of === of ? failed.why : "";
  const [taking, setTaking] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const took = useRef(false);
  const setAt = (next: number, better = false) => {
    took.current = false;
    setFound({ of, trial: trial!, at: next, better });
  };
  const loading = useRef(load);
  loading.current = load;
  const may = !!load;
  useEffect(() => {
    if (!may) return;
    const stop = new AbortController();
    setFailed(null);
    setFound(null);
    loading.current!(stop.signal).then((trial) => { if (!stop.signal.aborted) setFound({ of, trial, at: trial.start }); }, (error: unknown) => { if (!stop.signal.aborted) setFailed({ of, why: error instanceof Error ? error.message : String(error) }); });
    return () => stop.abort();
  }, [may, of, asked]);
  useEffect(() => {
    if (took.current) root.current?.focus({ preventScroll: true });
    took.current = false;
  }, [of]);

  const place = trial?.steps[at];
  const step: TrialStep | undefined = place && better ? { ...place, ...better, offered: true } : place;
  const aside = !!trial && (at !== trial.start || !!better);
  const tried = aside && typeof step?.build === "number" ? trial.builds[step.build]! : null;
  const now = tried ?? card;
  const changed = tried?.changed ?? [];
  const go = (showBetter: boolean) => { setAt(trial!.start, showBetter); slider.current?.focus(); };
  const take = async () => {
    setTaking(true);
    took.current = true;
    await onTake!({ name: trial!.name, from: trial!.from, budget: step!.budget, seen: tried!.seen, label: step!.label, better: !!better });
    setTaking(false);
  };
  const beyond = !!step && step.build === null;
  const last = trial ? trial.steps.length - 1 : 0;
  const own = trial?.steps[trial.start];
  /** Said only when the slider has stopped. Its amount and its heading are said by the slider itself. */
  const [said, setSaid] = useState("");
  const words = aside && step ? [...(tried ? [...tried.gains, ...tried.losses] : []), step.detail].join(". ") : "";
  useEffect(() => {
    setSaid("");
    if (!words) return;
    const wait = setTimeout(() => setSaid(words), SAY_AFTER_MS);
    return () => clearTimeout(wait);
  }, [at, words]);

  return (
    <div className="pc-sheet" ref={root} tabIndex={-1}>
      <div className="pc-in">
        <figure className={`pc-paper ${beyond ? "none" : ""}`}><PcDrawing lines={now.lines} changed={changed} /></figure>
        {may && (
          <div className="pc-if">
            <label htmlFor={id}>{say("A gdyby budżet był", "What if the budget were")}</label>
            <output htmlFor={id} aria-live="off">{step?.label ?? "…"}</output>
            <div className="pc-track" style={{ "--own": trial && last ? trial.start / last : 0 } as CSSProperties}>
              <input id={id} ref={slider} type="range" min={0} max={last} step={1} value={at} disabled={!trial || taking} aria-valuetext={step && `${step.label}. ${step.title}.`} onChange={(e) => setAt(Number(e.target.value))} />
              {own && <small aria-hidden="true">{say("teraz", "now")} {own.label}</small>}
            </div>
          </div>
        )}
        <div className="pc-side">
          {(may || children) && (
            <section className="pc-note" aria-label={aside ? say("Co się zmienia", "What changes") : say("O tym zestawie", "About this build")}>
              {!may ? children : problem ? <>{children}<p>{problem}</p><button type="button" onClick={() => setAsked(asked + 1)}>{say("Spróbuj ponownie", "Try again")}</button></>
                : !step ? <>{children}<p role="status">{say("Liczę zestawy dla innych kwot…", "Counting builds for other amounts…")}</p></>
                : !aside && children ? children
                : <><h3>{step.title}</h3>{tried && <Changes build={tried} />}{step.detail && <p>{step.detail}</p>}{tried && <><p className={tried.ok ? "ok" : "bad"}>{tried.verdict}</p><PcChecks checks={tried.checks} /></>}</>}
              {trial?.better && !aside && <div className="better"><b>{say("W tym budżecie zmieści się lepszy zestaw.", "A better build fits this budget.")}</b> <button type="button" onClick={() => go(true)}>{say("Pokaż", "Show it")}</button></div>}
              <small>{say("Ceny są szacunkowe.", "The prices are estimates.")}</small>
              {aside && <div className="row">
                {step?.offered && (onTake ? <button type="button" className="main" disabled={busy || taking} onClick={() => void take()}>{taking ? say("Zapisuję…", "Saving…") : better ? say("Weź ten zestaw", "Take this build") : say(`Weź budżet ${step.label}`, `Take the budget of ${step.label}`)}</button> : instead)}
                <button type="button" className="txt" disabled={taking} onClick={() => go(false)}>{better ? say("Wróć do swojego zestawu", "Back to your build") : say(`Wróć do ${own!.label}`, `Back to ${own!.label}`)}</button>
              </div>}
            </section>
          )}
          <span className="vh" role="status">{said}</span>
          {(tried || !ownParts) && <PcParts card={now} own={card.lines} changed={changed} beyond={beyond} />}
        </div>
      </div>
      {ownParts && <div className="pc-own" hidden={!!tried}>{beyond && <NowTitle />}{ownParts}</div>}
    </div>
  );
}
