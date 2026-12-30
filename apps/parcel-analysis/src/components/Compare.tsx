import { useSay } from "language/react";
import { useEffect, useRef, useState } from "react";
import { designText } from "@/lib/garden/designText";
import { variantName } from "@/lib/names";
import type { Variant } from "@/lib/project";
import type { CheckResult } from "@/lib/rules/check";
import type { Skill } from "@/lib/skills";
import type { ParcelCard } from "@/lib/types";
import { figuresOf } from "./figures";
import { type Layers, PlotScene, wholePlot } from "./PlotScene";

const NONE = new Set<string>();
const of = (c: CheckResult, status: string) => c.results.filter((r) => r.status === status);
const named = (c: CheckResult, status: string) => new Set(of(c, status).flatMap((r) => r.elements));

interface Props {
  card: ParcelCard;
  garden: boolean;
  skills: Skill[];
  variants: Variant[];
  checks: CheckResult[];
  active: number;
  photo: boolean;
  onTake: (i: number) => void;
}

export function Compare({ card, garden, skills, variants, checks, active, photo, onTake }: Props) {
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const figures = figuresOf(garden, say);
  return (
    <div className="versus" ref={box} tabIndex={-1} role="group" aria-label={say("Porównanie wariantów", "Comparison of the variants")} data-testid="compare">
      {variants.map((v, i) => {
        const check = checks[i];
        if (!check) return null;
        const best = (value: (c: CheckResult) => number) => checks.length > 1 && checks.every((c, j) => j === i || value(check) > value(c) + 0.05);
        const name = variantName(v.layout.name, skills);
        return (
          <section key={i} aria-label={name}>
            <h2>{name}</h2>
            <Still card={card} variant={v} garden={garden} photo={photo} failing={named(check, "fail")} label={say(`Rzut: ${name}`, `Drawing: ${name}`)} />
            <button type="button" className={i === active ? "main" : undefined} onClick={() => onTake(i)}>{say("Pracuj na tym wariancie", "Work on this variant")}</button>
            <dl className="kv">
              {figures.map((f) => <div key={f.name}><dt>{f.name}</dt><dd className={best(f.value) ? "num more" : "num"}>{f.text(check)}</dd></div>)}
              <div><dt>{say("Naruszone reguły", "Broken rules")}</dt><dd className="num">{of(check, "fail").length}</dd></div>
              <div><dt>{say("Do sprawdzenia", "To check")}</dt><dd className="num">{of(check, "verify").length}</dd></div>
            </dl>
            <p className="about">{designText(v.layout)}</p>
          </section>
        );
      })}
    </div>
  );
}

function Still({ card, variant, garden, photo, failing, label }: { card: ParcelCard; variant: Variant; garden: boolean; photo: boolean; failing: Set<string>; label: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<[number, number]>([520, 400]);
  useEffect(() => {
    const seen = new ResizeObserver(([entry]) => { const { width, height } = entry!.contentRect; if (width && height) setSize([width, height]); });
    seen.observe(svg.current!);
    return () => seen.disconnect();
  }, []);
  const { at, perPixel } = wholePlot(card, size);
  const [width, height] = [size[0] * perPixel, size[1] * perPixel];
  const layers: Layers = { photo, plan: false, area: false, labels: false };
  return (
    <svg ref={svg} className="plot still" viewBox={`${at[0] - width / 2} ${-at[1] - height / 2} ${width} ${height}`} role="img" aria-label={label}>
      <PlotScene card={card} elements={variant.layout.elements} garden={garden} layers={layers} moment={null} sunLayer="none" failing={failing} verify={NONE} selected={null} access={null} perPixel={perPixel} />
    </svg>
  );
}
