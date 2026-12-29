import { type KeyboardEvent, useEffect, useMemo, useState } from "react";
import example from "@/lib/flow/example.json";
import { BOX, type Box, BOXES, type BoxType, CANVAS, curve, GROUPS, hops, LINKS, linkKey } from "@/lib/flow/graph";
import type { Step } from "@/lib/flow/trace";
import type { AppState } from "@/lib/server/service";
import type { Traces } from "./Shell";

const LEGEND: [BoxType, string][] = [["view", "Ekran"], ["guard", "Wejście na serwer"], ["code", "Kod"], ["model", "Model językowy"], ["data", "Dane"], ["outside", "Internet"]];
const byId = new Map(BOXES.map((b) => [b.id, b]));
const nameOf = (id: string) => byId.get(id)!.label;
const HOP_MS = 650;

export function Architecture({ app, traces }: { app: AppState; traces: Traces }) {
  const runs = useMemo(() => {
    const own: { name: string; steps: Step[] }[] = [];
    if (traces.needs || traces.builds) own.push({ name: "Twój ostatni dobór", steps: [...(traces.needs ?? []), ...(traces.builds ?? [])] });
    if (traces.revise) own.push({ name: "Twoje ostatnie dopasowanie", steps: traces.revise });
    return [...own, { name: `Przykład: prawdziwy przebieg z ${example.date.split("-").reverse().join(".")}`, steps: example.steps as Step[] }];
  }, [traces]);
  const [run, setRun] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const [hop, setHop] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const steps = (runs[run] ?? runs[0]!).steps;
  const now = step === null ? null : steps[step] ?? null;
  const path = useMemo(() => (now ? hops(now.path) : []), [now]);

  useEffect(() => {
    if (!playing || !now) return;
    const timer = setTimeout(() => {
      if (hop < path.length - 1) return setHop(hop + 1);
      if (step! < steps.length - 1) {
        setStep(step! + 1);
        return setHop(0);
      }
      setPlaying(false);
    }, HOP_MS);
    return () => clearTimeout(timer);
  }, [playing, now, hop, path.length, step, steps.length]);

  const go = (to: number) => {
    const next = Math.min(steps.length - 1, Math.max(0, to));
    setPlaying(false);
    setPicked(null);
    setStep(next);
    setHop(Math.max(0, hops(steps[next]!.path).length - 1));
  };
  const play = () => {
    setPicked(null);
    if (!playing && (step === null || (step === steps.length - 1 && hop >= path.length - 1))) {
      setStep(0);
      setHop(0);
    }
    setPlaying(!playing);
  };
  const choose = (index: number) => {
    setRun(index);
    setStep(null);
    setPlaying(false);
  };

  const walked = path.slice(0, hop + 1);
  const walkedLinks = new Set(walked.map(([a, b]) => linkKey(a, b)));
  const focus = hovered ?? picked;
  const near = new Set(focus ? [focus, ...LINKS.flatMap((l) => (l.from === focus ? [l.to] : l.to === focus ? [l.from] : []))] : walked.flat());
  const active = focus ? null : walked.at(-1);
  const sub = (b: Box) => (b.id === "model" ? app.model.name || "nieustawiony" : b.id === "catalog" ? `${app.catalog.length} prawdziwe części` : b.id === "price-info" ? `do ${app.prices.to.split("-").reverse().join(".")}` : b.sub);
  const detail = picked ? byId.get(picked)! : null;
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    setPicked(picked === id ? null : id);
  };

  return (
    <div className="flow">
      <section className="ask">
        <h2>Jak to jest połączone</h2>
        <p><small>Model tylko wybiera części. To, czy pasują i ile kosztują, liczy kod. Kliknij element, żeby zobaczyć, co robi i w którym jest pliku.</small></p>
        <div className="canvas">
          <svg viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} role="group" aria-label="Schemat aplikacji">
            {GROUPS.map((g) => <g key={g.label} className="group"><rect x={g.x} y={g.y} width={g.width} height={g.height} rx={12} /><text x={g.x + 12} y={g.y + 22}>{g.label}</text></g>)}
            {LINKS.map((l) => {
              const on = focus ? l.from === focus || l.to === focus : walkedLinks.has(linkKey(l.from, l.to));
              return <path key={linkKey(l.from, l.to)} className={`link${l.rare ? " rare" : ""}${on ? " on" : near.size ? " dim" : ""}`} d={curve(byId.get(l.from)!, byId.get(l.to)!)} />;
            })}
            {BOXES.map((b) => (
              <g key={b.id} className={`box ${b.type}${near.size && !near.has(b.id) ? " dim" : ""}${active?.[1] === b.id || picked === b.id ? " on" : ""}`} transform={`translate(${b.x} ${b.y})`} role="button" tabIndex={0}
                aria-pressed={picked === b.id} aria-label={`${b.label}, ${sub(b)}`} data-testid={`box-${b.id}`} onClick={() => setPicked(picked === b.id ? null : b.id)} onKeyDown={(e) => onKey(e, b.id)}
                onMouseEnter={() => setHovered(b.id)} onMouseLeave={() => setHovered(null)}>
                <rect width={BOX.width} height={BOX.height} rx={9} />
                <text x={BOX.width / 2} y={21}>{b.label}</text><text className="sub" x={BOX.width / 2} y={38}>{sub(b)}</text>
              </g>
            ))}
            {active && <circle key={`${step}-${hop}`} className="packet" r={7}><animateMotion dur={`${HOP_MS - 100}ms`} fill="freeze" begin="indefinite" path={curve(byId.get(active[0])!, byId.get(active[1])!)} ref={(el) => { (el as SVGAnimationElement | null)?.beginElement(); }} /></circle>}
          </svg>
        </div>
        <ul className="legend">{LEGEND.map(([type, label]) => <li key={type}><span className={`swatch ${type}`} />{label}</li>)}<li><span className="swatch rare" />poza zwykłym przebiegiem</li></ul>
      </section>
      <aside>
        <section className="ask">
          <h2>Odtwórz przebieg</h2>
          <label htmlFor="run">Przebieg<select id="run" value={run} onChange={(e) => choose(Number(e.target.value))}>{runs.map((r, i) => <option key={r.name} value={i}>{r.name}</option>)}</select></label>
          <div className="row">
            <button type="button" aria-label="Poprzedni krok" disabled={!step} onClick={() => go((step ?? 0) - 1)}>◀</button>
            <button type="button" className="primary" onClick={play}>{playing ? "Pauza" : "Odtwórz"}</button>
            <button type="button" aria-label="Następny krok" disabled={step === steps.length - 1} onClick={() => go(step === null ? 0 : step + 1)}>▶</button>
            <small>{step === null ? 0 : step + 1} / {steps.length}</small>
          </div>
          <ol className="steps" data-testid="steps">{steps.map((s, i) => (
            <li key={i}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => go(i)}><span>{s.title}{s.variant && <small> · {s.variant}</small>}</span>{s.ms !== null && <small>{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toLocaleString("pl-PL", { maximumFractionDigits: 1 })} s`}</small>}</button></li>
          ))}</ol>
        </section>
        <section className="ask" aria-live="polite" data-testid="detail">
          {detail ? <><h2>{detail.label}</h2><p>{detail.what}</p>{detail.file && <p><code>{detail.file}</code></p>}<p><small>Połączone z: {LINKS.flatMap((l) => (l.from === detail.id ? [nameOf(l.to)] : l.to === detail.id ? [nameOf(l.from)] : [])).join(", ")}</small></p></>
            : now ? <><h2>{now.title}</h2><p>{now.detail}</p><p><small>{now.path.map(nameOf).join(" → ")}</small></p></>
            : <p><small>Kliknij element schematu albo odtwórz przebieg. Zapis przebiegu nie zawiera Twojego opisu i zostaje w tej karcie.</small></p>}
        </section>
      </aside>
    </div>
  );
}
