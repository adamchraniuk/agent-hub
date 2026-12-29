import { type GraphNodeKind, hops } from "agent-graph";
import { GraphCanvas } from "agent-graph/react";
import { useEffect, useMemo, useState } from "react";
import example from "@/lib/flow/example.json";
import { liveGraph } from "@/lib/flow/graph";
import type { Step } from "@/lib/flow/trace";
import type { AppState } from "@/lib/server/service";
import type { Traces } from "./Shell";

const LEGEND: [GraphNodeKind, string][] = [["ui", "Ekran"], ["route", "Wejście na serwer"], ["agent", "Kod"], ["model", "Model językowy"], ["state", "Dane"], ["outside", "Internet"]];
const HOP_MS = 650;

export function Architecture({ app, traces }: { app: AppState; traces: Traces }) {
  const graph = useMemo(() => liveGraph({ model: app.model.name, parts: app.catalog.length, pricesTo: app.prices.to }), [app]);
  const nameOf = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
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

  const detail = graph.nodes.find((n) => n.id === picked);
  const neighbours = detail ? graph.edges.flatMap((e) => (e.from === detail.id ? [e.to] : e.to === detail.id ? [e.from] : [])).map(nameOf) : [];

  return (
    <div className="flow">
      <section className="ask">
        <h2>Jak to jest połączone</h2>
        <p><small>Model tylko wybiera części. To, czy pasują i ile kosztują, liczy kod. Kliknij element, żeby zobaczyć, co robi i w którym jest pliku.</small></p>
        <div className="canvas">
          <GraphCanvas graph={graph} selected={picked} onSelect={setPicked} walked={path.slice(0, hop + 1)} hopKey={`${step}-${hop}`} />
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
          {detail ? <><h2>{detail.label}</h2><p>{detail.what}</p>{detail.code?.map((file) => <p key={file}><code>{file}</code></p>)}<p><small>Połączone z: {neighbours.join(", ")}</small></p></>
            : now ? <><h2>{now.title}</h2><p>{now.detail}</p><p><small>{now.path.map(nameOf).join(" → ")}</small></p></>
            : <p><small>Kliknij element schematu albo odtwórz przebieg. Zapis przebiegu nie zawiera Twojego opisu i zostaje w tej karcie.</small></p>}
        </section>
      </aside>
    </div>
  );
}
