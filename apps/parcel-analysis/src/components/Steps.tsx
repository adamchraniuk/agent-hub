import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { type KeyboardEvent, useEffect, useRef } from "react";

export const STEPS = { card: { pl: "Działka", en: "Plot" }, plan: { pl: "Plan", en: "Plan" }, brief: { pl: "Zamierzenie", en: "Brief" }, design: { pl: "Projekt", en: "Design" }, decision: { pl: "Decyzja", en: "Decision" } } satisfies Record<string, Both>;
export type Step = keyof typeof STEPS;
const ORDER = Object.keys(STEPS) as Step[];

interface Props {
  step: Step;
  done: Record<Step, boolean>;
  onStep: (step: Step) => void;
  /** Absent in the hub, where the conversation chooses the plot. */
  onOther?: () => void;
}

export function Steps({ step, done, onStep, onOther }: Props) {
  const say = useSay();
  const language = useLanguage();
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [row, tab] = [tabs.current!, tabs.current!.querySelector<HTMLElement>("[aria-selected=true]")!];
    const [a, b] = [row.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (b.left < a.left || b.right > a.right) row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [step]);
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    onStep(ORDER[(ORDER.indexOf(step) + by + ORDER.length) % ORDER.length]!);
    requestAnimationFrame(() => tabs.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus());
  };
  return (
    <div className="steps-row">
      <div ref={tabs} className="tabs" role="tablist" aria-label={say("Kroki", "Steps")} onKeyDown={keys}>
        {ORDER.map((id) => (
          <button key={id} type="button" role="tab" id={`step-${id}`} aria-selected={step === id} aria-controls="step" tabIndex={step === id ? 0 : -1} onClick={() => onStep(id)}>
            {done[id] && <><span className="done" aria-hidden="true">✓</span><span className="vh">{say("Gotowe:", "Done:")} </span> </>}{STEPS[id][language]}
          </button>
        ))}
      </div>
      {onOther && <button type="button" className="txt other" onClick={onOther}>{say("Inna działka", "Another plot")}</button>}
    </div>
  );
}
