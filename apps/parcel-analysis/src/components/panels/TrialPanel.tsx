import { useSay } from "language/react";
import { useEffect, useId, useRef } from "react";
import { sizeText } from "@/lib/garden/labels";
import { bounds, gap, polygonDistance } from "@/lib/geo/polygon";
import { named } from "@/lib/names";
import { type CheckResult, shapeOf } from "@/lib/rules/check";
import { boundaryLimit, toBoundary, tooClose, toRoofs } from "@/lib/rules/garden";
import { sentenceOf } from "@/lib/rules/headline";
import { distanceFrom, farthestFrom, searchStep } from "@/lib/rules/place";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { num } from "../api";
import type { useTrial } from "../useTrial";

type Trial = ReturnType<typeof useTrial>;
interface Props {
  card: ParcelCard;
  trial: Trial;
  /** As they are shown, with the tried place. */
  elements: LayoutElement[];
  check: CheckResult;
  onCancel: () => void;
}

const NEAR_M = 6;

export function TrialPanel({ card, trial, elements, check, onCancel }: Props) {
  const say = useSay();
  const slider = useId();
  const main = useRef<HTMLButtonElement>(null);
  /** A press of one main button puts the next one in its place, and the keyboard goes on there. */
  const pressed = useRef(false);
  const { on, done } = trial;
  const state = done ? "done" : on?.stopped.length ? "stopped" : on?.moved ? "fits" : "start";
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    main.current?.focus({ preventScroll: true });
  }, [state]);
  const element = (on ?? done)?.element;
  if (!element) return null;
  const press = (go: () => void) => () => { pressed.current = true; go(); };

  const limit = boundaryLimit(element);
  const rule = limit && check.results.find((r) => r.id === limit.rule);
  const edge = toBoundary(card, element);
  const roofs = rule?.id === "fire" ? toRoofs(card, elements, element) : Infinity;
  const atLeast = rule && limit ? say(`min. ${num(limit.metres, limit.metres % 1 ? 1 : 0)} m, ${named(rule.source)}`, `at least ${num(limit.metres, limit.metres % 1 ? 1 : 0)} m, ${named(rule.source)}`) : "";
  const tone = (d: number) => (rule && tooClose(d, element) ? (rule.status === "fail" ? "bad" : "warn") : undefined);

  const clashes = (on?.stopped ?? []).filter((b) => b.rule.id === "overlap" && b.elements.includes(element.id)).map((b) => elements.find((e) => e.id === b.elements.find((id) => id !== element.id))!);
  const box = bounds(shapeOf(element));
  const beside = elements.filter((e) => e.id !== element.id && gap(bounds(shapeOf(e)), box) < NEAR_M).map((e) => ({ e, d: polygonDistance([shapeOf(e)], [shapeOf(element)]) })).filter((x) => x.d > 0).toSorted((a, b) => a.d - b.d)[0];
  const others = (on?.stopped ?? []).slice(1, 4);
  const toCheck = on ? check.results.filter((r) => r.status === "verify" && r.level === "law" && r.elements.includes(element.id)) : [];
  const metres = (d: number) => `${num(Math.max(0, d), 2)} m`;
  const value = on?.edge ? distanceFrom(on.edge, element) : 0;
  return (
    <div className="trial" data-testid="trial">
      <p className={`verdict ${state} ${state === "fits" && toCheck.length ? "to-check" : ""}`} role="status">
        {state === "done" ? say("Przesunięte", "Moved") : state === "stopped" ? sentenceOf(card, elements, on!.stopped[0]!) : state === "fits" ? (toCheck.length ? say("Mieści się, ale to trzeba sprawdzić", "It fits, but this needs checking") : say("Tu się mieści", "It fits here")) : say("Stoi tu teraz", "It stands here now")}
      </p>
      {state === "stopped" && on!.nearest === null && <p className="note" data-testid="no-place">{say(`Nie ma wolnego miejsca: ${element.label} nie zmieści się na tej działce bez obracania albo zmiany czegoś innego. Sprawdzone co ${num(searchStep(card) * 100, 0)} cm.`, `There is no free place: ${element.label} does not fit on this plot without turning it or changing something else. Checked every ${num(searchStep(card) * 100, 0)} cm.`)}</p>}
      {toCheck.length > 0 && <p className="note" data-testid="to-check">{say("Do sprawdzenia", "To check")}: {toCheck.map((r) => `${named(r.title)} (${named(r.source)})`).join("; ")}</p>}
      {others.length > 0 && <ul className="dots">{others.map((b) => <li key={b.key}>{sentenceOf(card, elements, b)}</li>)}</ul>}
      {on?.edge && (
        <div className="distance">
          <label htmlFor={slider}>{say("A gdyby do granicy było", "What if the boundary were at")}</label> <strong aria-hidden="true">{metres(value)}</strong>
          <input id={slider} type="range" min={0} max={Math.floor(farthestFrom(on.edge, card, element) * 10) / 10} step={0.1} value={Math.max(0, value)} aria-valuetext={say(`${metres(value)} od granicy`, `${metres(value)} from the boundary`)} onChange={(e) => trial.slide(Number(e.target.value))} />
        </div>
      )}
      <dl className="measures">
        {Number.isFinite(edge) && <div className={tone(edge)} data-testid="to-boundary"><dt>{say("Do najbliższej granicy", "To the nearest boundary")}{atLeast && <small>{atLeast}</small>}</dt><dd>{metres(edge)}</dd></div>}
        {Number.isFinite(roofs) && <div className={tone(roofs)}><dt>{say("Do budynku i zadaszeń", "To buildings and roofs")}<small>{atLeast}</small></dt><dd>{metres(roofs)}</dd></div>}
        {clashes.map((e) => <div key={e.id} className="bad"><dt>{e.label}</dt><dd>{say("nachodzi", "overlaps")}</dd></div>)}
        {!clashes.length && beside && <div><dt>{say("Najbliżej stoi", "The closest thing")}<small>{beside.e.label}</small></dt><dd>{metres(beside.d)}</dd></div>}
        <div><dt>{say("Rozmiar", "Size")}</dt><dd>{sizeText(element)}</dd></div>
      </dl>
      {on && <small>{say("Przeciągnij na planie, użyj strzałek albo suwaka. Przerywany kształt to miejsce, w którym stoi teraz. Nic się nie zapisuje, dopóki nie wybierzesz „Przesuń tutaj”.", "Drag it on the plan, or use the arrows or the slider. The broken outline is where it stands now. Nothing is saved until you choose “Move it here”.")}</small>}
      <div className="row actions">
        {state === "done" && <button ref={main} type="button" onClick={press(trial.takeBack)}>{say("Cofnij", "Undo")}</button>}
        {state === "fits" && <button ref={main} type="button" className="main" onClick={press(trial.accept)}>{say("Przesuń tutaj", "Move it here")}</button>}
        {state === "stopped" && on!.nearest !== null && (
          <button type="button" className="main" disabled={!on!.nearest} onClick={press(() => trial.to(on!.nearest!))}>
            {on!.nearest ? say("Ustaw w najbliższym miejscu", "Put it in the nearest place") : say("Szukam miejsca…", "Looking for a place…")}
          </button>
        )}
        {on && <button type="button" className="cancel" onClick={onCancel}>{say("Zostaw, jak było", "Leave it as it was")}</button>}
      </div>
    </div>
  );
}
