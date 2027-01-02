"use client";

import "../app/admin.css";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { seconds, useApi, when } from "./api";
import { useSay } from "language/react";
import type { GraphNode } from "agent-graph";
import { GraphCanvas } from "agent-graph/react";
import { AGENT_IDS, agentNames, type GraphView } from "@/lib/contract";
import { stepTitle } from "./stepWords";

const TABS = ["hub", ...AGENT_IDS] as const;
type Tab = (typeof TABS)[number];
const HOP_MS = 650;
const STEP_PAUSE_MS = 900;
const KINDS: Record<GraphNode["kind"], string> = { actor: "Person", ui: "Screen", route: "HTTP address", agent: "Code", model: "Language model", tool: "Tool", state: "Data", storage: "Data on disk", outside: "Internet" };
const kindName = (kind: GraphNode["kind"], tab: Tab) => (tab === "hub" && kind === "tool" ? "Agent" : KINDS[kind]);
const json = (value: unknown) => { const text = JSON.stringify(value, null, 2) ?? ""; return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text; };

export function GraphsPage({ agent, source }: { agent?: string; source?: string }) {
  const say = useSay();
  const names = agentNames(say);
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === agent) ?? "hub");
  const [wanted, setWanted] = useState(source ?? "");
  const { data, error } = useApi<GraphView>(`/api/graphs/${tab}${wanted ? `?source=${encodeURIComponent(wanted)}` : ""}`);
  const [shown, setShown] = useState<{ tab: Tab; view: GraphView } | null>(null);
  if (data && shown?.view !== data) setShown({ tab, view: data });
  const view = shown?.tab === tab ? shown.view : null;
  return (
    <main className="stack wide report">
      <header><h1>{say("Jak to jest połączone", "How it is connected")}</h1></header>
      <div className="subtabs" role="group" aria-label={say("Graf", "Graph")}>{TABS.map((t) => <button type="button" key={t} aria-pressed={t === tab} onClick={() => { setTab(t); setWanted(""); }}>{t === "hub" ? say("Cały hub", "The whole hub") : names[t]}</button>)}</div>
      {error && <p className="problem">{error}</p>}
      {!view && !error && <p className="quiet">{say("Wczytuję graf…", "Loading the graph…")}</p>}
      {view && !(error && !data) && <Flow key={tab} tab={tab} view={view} loading={!data} onSource={setWanted} />}
    </main>
  );
}

function Flow({ tab, view, loading, onSource }: { tab: Tab; view: GraphView; loading: boolean; onSource: (source: string) => void }) {
  const { graph, steps } = view;
  const say = useSay();
  const [at, setAt] = useState(-1);
  const [hop, setHop] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [replayed, setReplayed] = useState(view);
  const list = useRef<HTMLOListElement>(null);
  if (replayed !== view) { setReplayed(view); setAt(-1); setHop(0); setPlaying(false); }

  const step = steps[at];
  const last = steps.length - 1;
  const hopCount = step?.hops.length ?? 0;
  const moving = hop < hopCount - 1;
  useEffect(() => {
    if (at < 0 || (!moving && !playing)) return;
    const timer = setTimeout(() => {
      if (moving) return setHop(hop + 1);
      if (at >= last) return setPlaying(false);
      setAt(at + 1);
      setHop(0);
    }, (moving ? HOP_MS : STEP_PAUSE_MS) / speed);
    return () => clearTimeout(timer);
  }, [at, hop, moving, playing, last, speed]);
  useEffect(() => { list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [at]);

  const go = (to: number, play = false) => {
    if (!steps.length) return;
    setPlaying(play);
    setAt(Math.min(last, Math.max(0, to)));
    setHop(0);
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("select, input") || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    e.preventDefault();
    go(at + (e.key === "ArrowRight" ? 1 : -1));
  };
  const nameOf = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  const node = graph.nodes.find((n) => n.id === selected);
  const links = node ? graph.edges.filter((e) => e.from === node.id || e.to === node.id).map((e) => ({ other: e.from === node.id ? e.to : e.from, out: e.from === node.id, label: e.label })) : [];
  const kinds = (Object.keys(KINDS) as GraphNode["kind"][]).filter((k) => k !== "actor" && k !== "storage" && graph.nodes.some((n) => n.kind === k || (k === "state" && n.kind === "storage")));
  return (
    <div className="flow" onKeyDown={onKey}>
        <section className="flow-replay">
          <h2>{say("Odtwórz prawdziwy przebieg", "Replay a real run")}</h2>
          {view.sources.length > 0 && (
            <label className="field">{say("Rozmowa lub przebieg", "Conversation or run")}
              <select value={view.source} disabled={loading} onChange={(e) => onSource(e.target.value)}>
                {!view.source && <option value="" disabled>{say("Wybierz…", "Choose…")}</option>}
                {view.sources.map((s) => <optgroup key={s.group} label={s.group}>{s.items.map((i) => <option key={i.value} value={i.value}>{i.at?.includes("T") ? `${when(i.at)} · ` : ""}{i.label}</option>)}</optgroup>)}
              </select>
            </label>
          )}
          {view.note && <p className="quiet">{view.note}</p>}
          {steps.length > 0 && (
            <>
              <div className="flow-controls">
                <button type="button" aria-label={say("Poprzedni krok", "Previous step")} disabled={at <= 0} onClick={() => go(at - 1)}>◀</button>
                <button type="button" className="main" onClick={() => (playing ? setPlaying(false) : at < 0 || (at >= last && !moving) ? go(0, true) : setPlaying(true))}>{playing ? say("Pauza", "Pause") : at >= last ? say("Od nowa", "Again") : say("Odtwórz", "Play")}</button>
                <button type="button" aria-label={say("Następny krok", "Next step")} disabled={at >= last} onClick={() => go(at + 1)}>▶</button>
                <label>{say("Tempo", "Speed")} <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}><option value={0.5}>0,5×</option><option value={1}>1×</option><option value={2}>2×</option></select></label>
                <span className="flow-count">{at + 1} / {steps.length}</span>
              </div>
              <ol className="flow-steps" ref={list}>{steps.map((s, i) => <li key={i}><button type="button" className={`tone-${s.tone ?? "ok"}${i < at ? " past" : ""}`} aria-current={i === at ? "step" : undefined} onClick={() => go(i)}><span className="step-dot" aria-hidden="true" /><span className="step-title">{stepTitle(s.title, say)}</span>{!!s.ms && <small>{seconds(s.ms)}</small>}</button></li>)}</ol>
            </>
          )}
        </section>
        {step && (
          <section className={`flow-step tone-${step.tone ?? "ok"}`}>
            <h2>{say("Krok", "Step")} {at + 1}</h2>
            <p className="heading">{stepTitle(step.title, say)}</p>
            {step.detail && <p className="text">{step.detail}</p>}
            {step.error && step.error !== step.detail && <p className="refusal">{step.error}</p>}
            {step.input !== undefined && <details><summary>{say("Dane wejściowe", "Input")}</summary><pre>{json(step.input)}</pre></details>}
            {step.output !== undefined && <details><summary>{say("Wynik", "Result")}</summary><pre>{json(step.output)}</pre></details>}
            {step.hops.length > 0 && <p className="hint">{[step.hops[0]!.from, ...step.hops.map((h) => h.to)].map(nameOf).join(" → ")}</p>}
          </section>
        )}
      <section className="flow-canvas">
        <p className="hint">{say("Najedź na pole, żeby zobaczyć jego połączenia. Kliknij, żeby zobaczyć szczegóły.", "Point at a box to see its links. Click it to see the details.")}</p>
        <p className="hint sideways">{say("Graf nie mieści się tu w całości: przesuń go w bok.", "The whole graph does not fit here: move it sideways.")}</p>
        <div className="flow-scroll"><GraphCanvas graph={graph} selected={selected} onSelect={setSelected} walked={step?.hops.slice(0, hop + 1) ?? []} hopKey={`${at}-${hop}`} /></div>
        <ul className="flow-legend" aria-label={say("Legenda", "Legend")}>
          {kinds.map((k) => <li key={k}><span className={`swatch kind-${k}`} />{kindName(k, tab)}</li>)}
          {graph.nodes.some((n) => n.needsApproval) && <li><span className="approval-dot" aria-hidden="true">✓</span>{say("Klient najpierw potwierdza", "The customer confirms first")}</li>}
          {graph.edges.some((e) => e.secondary) && <li><span className="dash" aria-hidden="true" />{say("Tylko w niektórych przypadkach", "Only in some cases")}</li>}
        </ul>
      </section>
        {node ? (
          <section className="flow-node" aria-label={node.label}>
            <header className="split"><h2>{kindName(node.kind, tab)}</h2><button type="button" className="txt" aria-label={say("Zamknij szczegóły", "Close the details")} onClick={() => setSelected(null)}>✕</button></header>
            <p className="heading">{node.label}{node.needsApproval && <span className="flag warn">{say("klient najpierw potwierdza", "the customer confirms first")}</span>}</p>
            {node.what && <p>{node.what}</p>}
            {node.modelText && <details><summary>{say("Co model czyta o tym narzędziu", "What the model reads about this tool")}</summary><p className="hint">{node.modelText}</p></details>}
            {links.length > 0 && <><h3>{say("Połączenia", "Links")}</h3><ul className="flow-links">{links.map((l) => <li key={`${l.other}-${l.out}`}><button type="button" className="txt" onClick={() => setSelected(l.other)}>{l.out ? "→" : "←"} {nameOf(l.other)}</button>{l.label && <small>{l.label}</small>}</li>)}</ul></>}
            {!!node.code?.length && <><h3>{say("Kod", "Code")}</h3><ul className="flow-links">{node.code.map((c) => <li key={c}><code>{c.replace("#L", ":")}</code></li>)}</ul></>}
          </section>
        ) : <section className="flow-node hint"><p>{say("Kliknij pole, żeby zobaczyć, co robi, z czym się łączy i gdzie jest w kodzie.", "Click a box to see what it does, what it connects to and where it is in the code.")}</p>{steps.length > 0 && <p>{say("← i → przechodzą po krokach.", "← and → go through the steps.")}</p>}</section>}
    </div>
  );
}
