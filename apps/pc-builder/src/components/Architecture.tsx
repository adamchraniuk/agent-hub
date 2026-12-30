import { type GraphNodeKind, hops } from "agent-graph";
import { GraphCanvas } from "agent-graph/react";
import { type Both, inSpoken, localeOf, say, spoken } from "language";
import { useEffect, useMemo, useState } from "react";
import { buildName } from "@/lib/buildNames";
import { day } from "@/lib/day";
import { example } from "@/lib/flow/example";
import { liveGraph } from "@/lib/flow/graph";
import type { Step } from "@/lib/flow/trace";
import type { AppState } from "@/lib/server/service";
import type { Traces } from "./Shell";

const LEGEND: [GraphNodeKind, Both][] = [
  ["ui", { pl: "Ekran", en: "Screen" }], ["route", { pl: "Wejście na serwer", en: "Way into the server" }], ["agent", { pl: "Kod", en: "Code" }],
  ["model", { pl: "Model językowy", en: "Language model" }], ["state", { pl: "Dane", en: "Data" }], ["outside", { pl: "Internet", en: "Internet" }],
];
const HOP_MS = 650;

export function Architecture({ app, traces }: { app: AppState; traces: Traces }) {
  const graph = useMemo(() => liveGraph({ model: app.model.name, parts: app.catalog.length, pricesTo: app.prices.to }), [app]);
  const nameOf = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  const runs = useMemo(() => {
    const own: { name: string; steps: Step[] }[] = [];
    if (traces.needs || traces.builds) own.push({ name: say("Twój ostatni dobór", "Your last choice of parts"), steps: [...(traces.needs ?? []), ...(traces.builds ?? [])] });
    if (traces.revise) own.push({ name: say("Twoje ostatnie dopasowanie", "Your last change"), steps: traces.revise });
    return [...own, { name: say(`Przykład: prawdziwy przebieg z ${day(example.date)}`, `Example: a real run from ${day(example.date)}`), steps: example.steps() }];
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
        <h2>{say("Jak to jest połączone", "How it is connected")}</h2>
        <p><small>{say("Model tylko wybiera części. To, czy pasują i ile kosztują, liczy kod. Kliknij element, żeby zobaczyć, co robi i w którym jest pliku.", "The model only chooses parts. Code works out whether they fit and what they cost. Click a box to see what it does and which file it is in.")}</small></p>
        <div className="canvas">
          <GraphCanvas graph={graph} selected={picked} onSelect={setPicked} walked={path.slice(0, hop + 1)} hopKey={`${step}-${hop}`} />
        </div>
        <ul className="legend">{LEGEND.map(([type, label]) => <li key={type}><span className={`swatch ${type}`} />{inSpoken(label)}</li>)}<li><span className="swatch rare" />{say("poza zwykłym przebiegiem", "outside a usual run")}</li></ul>
      </section>
      <aside>
        <section className="ask">
          <h2>{say("Odtwórz przebieg", "Replay a run")}</h2>
          <label className="f" htmlFor="run">{say("Przebieg", "Run")}<select id="run" value={run} onChange={(e) => choose(Number(e.target.value))}>{runs.map((r, i) => <option key={r.name} value={i}>{r.name}</option>)}</select></label>
          <div className="row">
            <button type="button" aria-label={say("Poprzedni krok", "Previous step")} disabled={!step} onClick={() => go((step ?? 0) - 1)}>◀</button>
            <button type="button" className="main" onClick={play}>{playing ? say("Pauza", "Pause") : say("Odtwórz", "Play")}</button>
            <button type="button" aria-label={say("Następny krok", "Next step")} disabled={step === steps.length - 1} onClick={() => go(step === null ? 0 : step + 1)}>▶</button>
            <small>{step === null ? 0 : step + 1} / {steps.length}</small>
          </div>
          <ol className="steps" data-testid="steps">{steps.map((s, i) => (
            <li key={i}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => go(i)}><span>{s.title}{s.variant && <small> · {buildName(s.variant)}</small>}</span>{s.ms !== null && <small>{s.ms < 1000 ? `${s.ms} ms` : `${(s.ms / 1000).toLocaleString(localeOf(spoken()), { maximumFractionDigits: 1 })} s`}</small>}</button></li>
          ))}</ol>
        </section>
        <section className="ask" aria-live="polite" data-testid="detail">
          {detail ? <><h2>{detail.label}</h2><p>{detail.what}</p>{detail.code?.map((file) => <p key={file}><code>{file}</code></p>)}<p><small>{say("Połączone z", "Connected to")}: {neighbours.join(", ")}</small></p></>
            : now ? <><h2>{now.title}</h2><p>{now.detail}</p><p><small>{now.path.map(nameOf).join(" → ")}</small></p></>
            : <p><small>{say("Kliknij element schematu albo odtwórz przebieg. Zapis przebiegu nie zawiera Twojego opisu i zostaje w tej karcie.", "Click a box in the graph or replay a run. The record of a run does not hold your description and stays in this tab.")}</small></p>}
        </section>
      </aside>
    </div>
  );
}
