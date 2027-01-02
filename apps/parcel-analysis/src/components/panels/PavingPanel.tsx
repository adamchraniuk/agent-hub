import { useSay } from "language/react";
import { useId } from "react";
import { SURFACE_NAMES } from "@/lib/garden/handmade";
import { leastPoints, PATH_WIDTH, type PavingKind } from "@/lib/garden/paving";
import { dimensionText } from "@/lib/garden/dimensions";
import { named } from "@/lib/names";
import type { CheckResult } from "@/lib/rules/check";
import { sentenceOf } from "@/lib/rules/headline";
import { brokenIn } from "@/lib/rules/place";
import type { ParcelCard } from "@/lib/types";
import { num } from "../api";
import type { PavingNumbers } from "../PavingHeading";
import type { Paving } from "../usePaving";

interface Props {
  card: ParcelCard;
  paving: Paving;
  numbers: PavingNumbers;
  check: CheckResult;
  disabled: boolean;
  onRemove: (id: string) => void;
}

const BAR = { width: 280, height: 14 };

export function PavingPanel({ card, paving, numbers, check, disabled, onRemove }: Props) {
  const say = useSay();
  const slider = useId();
  const { paved, green, plot, limit, enough } = numbers;
  const { element, drawn, corner, kind, line } = paving;
  const metres = (v: number) => `${num(v, 1)} m²`;
  const x = (percent: number) => (Math.min(100, Math.max(0, percent)) / 100) * BAR.width;
  const percent = (green / plot) * 100;
  const rule = check.results.find((r) => r.id === "plan-green");
  const broken = element ? brokenIn(check).filter((b) => b.elements.includes(element.id) && b.rule.id !== "plan-green") : [];
  const toCheck = element ? check.results.filter((r) => r.status === "verify" && r.elements.includes(element.id)) : [];
  const kinds: PavingKind[] = line ? ["path", "drive"] : ["drive", "terrace", "path"];
  const fewest = drawn && drawn.points.length <= leastPoints(drawn.line);
  return (
    <div className="paving" data-testid="paving">
      <div className="shape">
        {element ? <h3>{element.label}<small data-testid="paving-size">{dimensionText(element)}</small></h3> : paving.mode === "fix" ? <p>{say("Kliknij kostkę na planie, żeby ją poprawić.", "Click paving on the plan to correct it.")}</p> : <h3>{line ? say("Nowa ścieżka", "A new path") : say("Nowa powierzchnia", "A new surface")}</h3>}
        {kind && (
          <div className="seg" role="group" aria-label={say("Rodzaj", "Kind")}>
            {kinds.map((k) => <button key={k} type="button" aria-pressed={k === kind} disabled={disabled} onClick={() => paving.setKind(k)}>{say(SURFACE_NAMES[k].pl, SURFACE_NAMES[k].en)}</button>)}
          </div>
        )}
        {line && (
          <>
            <div className="distance">
              <label htmlFor={slider}>{say("Szerokość", "Width")}</label> <strong aria-hidden="true">{num(line.width, 1)} m</strong>
              <input id={slider} type="range" min={PATH_WIDTH.least} max={PATH_WIDTH.most} step={0.1} value={line.width} disabled={disabled} aria-valuetext={say(`${num(line.width, 1)} metra`, `${num(line.width, 1)} metres`)} onPointerDown={paving.startWidth} onFocus={paving.startWidth} onChange={(e) => paving.setLine({ width: Number(e.target.value) })} />
            </div>
            <div className="seg" role="group" aria-label={say("Zakręty", "Bends")}>
              <button type="button" aria-pressed={!line.round} disabled={disabled} onClick={() => paving.setLine({ round: false })}>{say("Proste zakręty", "Sharp bends")}</button>
              <button type="button" aria-pressed={!!line.round} disabled={disabled} onClick={() => paving.setLine({ round: true })}>{say("Łagodne zakręty", "Round bends")}</button>
            </div>
          </>
        )}
        {(broken.length > 0 || toCheck.length > 0) && (
          <ul className="dots" data-testid="paving-rules">
            {broken.map((b) => <li key={b.key}>{sentenceOf(card, paving.elements, b)}</li>)}
            {toCheck.map((r) => <li key={r.id}>{say("Do sprawdzenia", "To check")}: {named(r.title)} ({named(r.source)})</li>)}
          </ul>
        )}
        {element && (
          <div className="row">
            <button type="button" disabled={disabled || corner === null || !!fewest} onClick={() => paving.removeCorner()}>{corner === null ? say("Usuń narożnik", "Remove a corner") : say(`Usuń narożnik ${corner + 1}`, `Remove corner ${corner + 1}`)}</button>
            <button type="button" className="no" disabled={disabled} onClick={() => onRemove(element.id)}>{say("Usuń cały kształt", "Remove the whole shape")}</button>
            {corner === null ? <small>{say("Żeby usunąć narożnik, najpierw go kliknij.", "To remove a corner, click it first.")}</small> : fewest && <small>{line ? say("Ścieżka potrzebuje co najmniej 2 punktów.", "A path needs at least 2 points.") : say("Powierzchnia potrzebuje co najmniej 3 narożników.", "A surface needs at least 3 corners.")}</small>}
          </div>
        )}
      </div>
      <div className="numbers">
        <dl className="measures">
          <div className={enough ? undefined : "bad"} data-testid="green-left"><dt>{say("Zieleń, która zostaje", "Green area left")}<small>{say(`${num(percent, 1)}% działki`, `${num(percent, 1)}% of the plot`)}</small></dt><dd>{metres(green)}</dd></div>
          {limit
            ? <div data-testid="green-limit"><dt>{say("Najmniej zieleni", "Least green area")}<small>{num(limit.percent, limit.percent % 1 ? 1 : 0)}%, {named(limit.source)}{rule?.status === "verify" && say(", do sprawdzenia", ", to check")}</small></dt><dd>{metres(limit.area)}</dd></div>
            : <div data-testid="green-limit"><dt>{say("Najmniej zieleni", "Least green area")}</dt><dd>{say("limit nie jest znany", "the limit is not known")}</dd></div>}
          <div data-testid="paved"><dt>{say("Cała kostka", "All paving")}<small>{say("podjazdy, tarasy, ścieżki, miejsca na auto", "drives, terraces, paths, places for cars")}</small></dt><dd>{metres(paved)}</dd></div>
        </dl>
        {limit && (
          <svg className="green-bar" viewBox={`0 0 ${BAR.width} 24`} aria-hidden="true">
            <rect y={5} width={BAR.width} height={BAR.height} className="rest" /><rect y={5} width={x(percent)} height={BAR.height} className={enough ? "green" : "green short"} />
            <path d={`M${x(limit.percent)},0v24`} />
          </svg>
        )}
      </div>
      <details>
        <summary>{say("Klawiatura", "Keyboard")}</summary>
        <dl className="keys">
          <dt>Tab</dt><dd>{say("plan, kształty i narożniki", "the plan, shapes and corners")}</dd>
          <dt>{say("Strzałki", "Arrows")}</dt><dd>{say("0,5 m przy rysowaniu, 0,1 m dla narożnika", "0.5 m while drawing, 0.1 m for a corner")}</dd>
          <dt>{say("Shift i strzałki", "Shift and arrows")}</dt><dd>{say("0,1 m przy rysowaniu, 1 m dla narożnika", "0.1 m while drawing, 1 m for a corner")}</dd>
          <dt>Enter</dt><dd>{say("stawia narożnik albo dodaje go na boku", "puts a corner, or adds one on a side")}</dd>
          <dt>K</dt><dd>{say("kończy kształt", "finishes the shape")}</dd>
          <dt>Delete</dt><dd>{say("usuwa narożnik albo kształt", "removes a corner or a shape")}</dd>
          <dt>Escape</dt><dd>{say("przerywa rysowanie, a potem wychodzi", "stops the drawing, then leaves")}</dd>
          <dt>Alt</dt><dd>{say("przytrzymany wyłącza przyciąganie", "held down, turns the snapping off")}</dd>
        </dl>
      </details>
    </div>
  );
}
