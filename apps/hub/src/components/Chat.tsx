"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, messageOf, seconds, useApi } from "./api";
import { BadForm } from "./BadForm";
import { Fields, NorthdeskPart } from "./NorthdeskCards";
import { ParcelPanel } from "./ParcelPanel";
import { PcCard } from "./PcCard";
import { Text } from "./Text";
import { TextCard } from "./TextCard";
import { useNarrow } from "./useNarrow";
import { useWho } from "./Who";
import { useTalk } from "./useTalk";
import type { SalesMessage, SalesPart } from "@/lib/agents/vendor/northdesk/salesChat";
import { AGENT_IDS, AGENT_NAMES, type AgentId, type HubMessage, type RunRecord, type TaskView } from "@/lib/contract";
import { threadOf } from "@/lib/stream/thread";

const EXAMPLES = ["Potrzebuję 30 ryz papieru A4", "Komputer do gier w 1440p do 9000 zł", "Znajdź działkę: Białystok, Słonimska 1", "Przetłumacz na angielski: Spotkanie przełożone na piątek", "Zamów 10 ryz papieru i złóż komputer do biura do 5000 zł"];
const DECIDED = { rule: "reguła", model: "router", "rules-fallback": "słowa kluczowe, router nie odpowiedział" };
const LETTERS: Record<AgentId | "hub", string> = { northdesk: "Z", "pc-builder": "K", parcel: "D", writing: "T", hub: "A" };
type Mark = "good" | "bad";

const waits = (message: HubMessage) => message.parts.some((p) => "state" in p && p.state === "approval-requested" && !p.approval.isAutomatic);
/** The answers after the last message of the user. Only these can be handed over or repeated. */
const latest = (messages: HubMessage[]) => new Set(messages.slice(messages.findLastIndex((m) => m.role === "user") + 1).map((m) => m.id));

interface Props {
  id: string;
  /** False until the first message creates the conversation in the hub. */
  exists: boolean;
  parcelAgent: string;
  onChanged: () => void;
}

export function Chat({ id, exists, parcelAgent, onChanged }: Props) {
  const [draft, setDraft] = useState("");
  const [agent, setAgent] = useState<AgentId | "">("");
  const [variants, setVariants] = useState<{ pc?: { card: string; name: string }; parcel: number }>({ parcel: 0 });
  const [closed, setClosed] = useState<string | null>(null);
  /** On a narrow screen the plot covers the chat, so it opens only when asked for. */
  const [opened, setOpened] = useState<string | null>(null);
  const narrow = useNarrow();
  const { may } = useWho();
  const [explaining, setExplaining] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark | null>>({});
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  const { messages, tasks, offline, connect } = useTalk(id, exists);
  const history = useApi<RunRecord[]>(exists ? `/api/runs?conversation=${encodeURIComponent(id)}` : null);

  const taskOf = (message: HubMessage): TaskView | undefined => tasks.find((t) => t.messageId === message.id);
  const recent = latest(messages);
  const pcMessage = messages.findLast((m) => m.parts.some((p) => p.type === "data-pcBuilds"));
  const pcCard = pcMessage && `${pcMessage.id}${pcMessage.metadata?.runId}`;
  const pcVariant = variants.pc?.card === pcCard ? variants.pc?.name : undefined;
  const shown = messages.flatMap((m) => m.parts.map((p, i) => ({ p, key: `${m.id}${i}` }))).findLast(({ p }) => p.type === "data-parcel" || p.type === "data-map");
  const parcelId = shown?.p.type === "data-parcel" ? shown.p.data.parcelId : undefined;
  const mapData = shown?.p.type === "data-map" ? shown.p.data : undefined;
  /** The plot in the panel, or the map of one answer. */
  const target = parcelId ?? (mapData && shown?.key);
  const plot = target && (narrow ? opened === target : closed !== target) ? target : null;
  const openPanel = () => { setClosed(null); setOpened(target!); };
  const parcelBusy = tasks.some((t) => t.agentId === "parcel");
  // Each new or finished answer of this agent makes the panel load the plot again.
  const parcelState = messages.filter((m) => m.metadata?.agentId === "parcel").map((m) => `${m.metadata!.runId}${m.parts.length}${taskOf(m) ? "…" : ""}`).join();
  useEffect(() => { if (parcelBusy) setClosed(null); }, [parcelBusy]);
  const running = tasks.map((t) => `${t.id}${t.agentId}`).join();
  useEffect(() => { if (messages.length) onChanged(); }, [running, messages.length]);
  useEffect(() => { if (!running) setStopping(new Set()); }, [running]);

  const act = async (work: () => Promise<unknown>) => {
    try {
      await work();
      connect();
      setProblem("");
      return true;
    } catch (e) {
      setProblem(messageOf(e));
      return false;
    }
  };
  const ask = async (text: string, chosen?: AgentId) => {
    if (!text.trim() || sending) return;
    pinned.current = true;
    setSending(true);
    const own = text === draft;
    const agentId = chosen ?? (agent || undefined);
    if (await act(() => api("/api/chat", { method: "POST", body: { id, text: text.trim(), context: { agentId, pcVariant, parcelVariant: variants.parcel } } })) && own) setDraft("");
    setSending(false);
  };
  const decide = (messageId: string, approvalId: string, approved: boolean) => {
    pinned.current = true;
    return act(() => api("/api/decisions", { method: "POST", body: { conversationId: id, messageId, approvalId, approved } }));
  };
  const again = (runId: string, agentId?: AgentId) => act(() => api(`/api/runs/${encodeURIComponent(runId)}/again`, { method: "POST", body: { agentId } }));
  const halt = async (task: TaskView) => {
    setStopping((all) => new Set(all).add(task.id));
    if (!(await act(() => api(`/api/runs/${encodeURIComponent(task.id)}/stop`, { method: "POST" })))) setStopping(new Set());
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(draft); };
  const markOf = (runId: string) => (runId in marks ? marks[runId] : history.data?.find((r) => r.id === runId)?.mark);
  const mark = (runId: string, value: Mark) => {
    const before = markOf(runId) ?? null;
    const next = before === value ? null : value;
    setMarks((m) => ({ ...m, [runId]: next }));
    setExplaining(next === "bad" ? runId : null);
    api(`/api/runs/${runId}`, { method: "PATCH", body: { mark: next } }).then(() => setProblem(""), (e) => { setMarks((m) => ({ ...m, [runId]: before })); setProblem(messageOf(e)); });
  };

  const follow = (box: HTMLDivElement) => {
    const nearEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (nearEnd || box.scrollTop < lastTop.current) pinned.current = nearEnd;
    lastTop.current = box.scrollTop;
  };

  // Cards grow after they load their data, so the list follows its own height and not only new messages.
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const watch = new ResizeObserver(() => { if (pinned.current) box.scrollTop = box.scrollHeight; });
    watch.observe(box.firstElementChild!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [draft]);

  const part = (message: HubMessage, p: HubMessage["parts"][number], i: number) => {
    const open = recent.has(message.id) && !taskOf(message);
    if (p.type === "text") return p.text.trim() ? <div key={i} className="bubble"><Text text={p.text} /></div> : null;
    if (p.type === "data-problem") return <p key={i} className="problem">{p.data.text}{open && message.metadata && <> <button type="button" className="link" onClick={() => void again(message.metadata!.runId)}>Spróbuj ponownie</button></>}</p>;
    if (p.type === "data-pcBuilds") return <PcCard key={i} data={p.data} chosen={pcVariant} active={message.id === pcMessage?.id} onChoose={(name) => setVariants((v) => ({ ...v, pc: { card: pcCard!, name } }))} />;
    if (p.type === "data-text") return <TextCard key={i} data={p.data} />;
    if (p.type === "data-parcel") return (
      <div key={i} className="card plot-line"><span><strong>Działka {p.data.parcelId}</strong><small>{Math.round(p.data.area)} m² · {p.data.zone ?? "bez strefy"} · warianty: {p.data.variants}{p.data.zoningRead && !p.data.zoningConfirmed ? " · parametry czekają na zatwierdzenie" : ""}</small></span>{p.data.parcelId === parcelId && !plot && <button type="button" onClick={openPanel}>Otwórz panel</button>}</div>
    );
    if (p.type === "data-map") return (
      <div key={i} className="card plot-line"><span><strong>Mapa działek</strong><small>{p.data.label || "cała Polska"}</small></span>{`${message.id}${i}` === target && !plot && <button type="button" onClick={openPanel}>Otwórz mapę</button>}</div>
    );
    if (p.type === "data-choices") return <div key={i} className="row">{p.data.map((c) => <button type="button" className="round" key={c.send} disabled={!open} onClick={() => void ask(c.send, c.agentId ?? (message.metadata?.agentId === "hub" ? undefined : message.metadata?.agentId))}>{c.label}</button>)}</div>;
    if (p.type.startsWith("tool-")) {
      const thread = threadOf(messages, "northdesk", message.id) as unknown as SalesMessage[];
      return <NorthdeskPart key={i} part={p as unknown as SalesPart} thread={thread} onDecide={(approvalId, approved) => void decide(message.id, approvalId, approved)} />;
    }
    if (p.type === "data-route" || p.type === "step-start" || p.type === "data-status") return null;
    return <Fields key={i} title={p.type} value={p} />;
  };

  const show = (message: HubMessage) => {
    if (message.role === "user") return <article key={message.id} className="message user"><div className="bubble"><Text text={message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n")} /></div></article>;
    const meta = message.metadata;
    const agentId = meta?.agentId ?? "hub";
    const decision = message.parts.find((p) => p.type === "data-route")?.data;
    const task = taskOf(message);
    /** The hub needs the user to point to an agent. */
    const asks = agentId === "hub" && decision?.decision !== "self" && decision?.decision !== "none";
    const others = recent.has(message.id) && !waits(message) && <div className="row">{AGENT_IDS.filter((a) => a !== agentId).map((a) => <button type="button" key={a} className="round" onClick={() => void again(meta!.runId, a)}>{AGENT_NAMES[a]}</button>)}</div>;
    return (
      <article key={message.id} className={`message agent-${agentId}`} aria-label={AGENT_NAMES[agentId]}>
        <span className="avatar" aria-hidden="true">{LETTERS[agentId]}</span>
        <div className="parts">
          <p className="by"><strong>{AGENT_NAMES[agentId]}</strong>{decision && <span title={decision.reason}>{decision.decision === "handoff" ? `${decision.reason} · ` : ""}{DECIDED[decision.by]}{decision.by === "rule" ? "" : ` ${seconds(decision.ms)}`}</span>}</p>
          {meta?.asked && <p className="quiet">Sprawa: „{meta.asked}”</p>}
          {message.parts.map((p, i) => part(message, p, i))}
          {task && (
            <p className="bubble typing" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span>{task.note}
              <button type="button" className="link" disabled={stopping.has(task.id)} aria-label={`Zatrzymaj: ${AGENT_NAMES[agentId]}`} onClick={() => void halt(task)}>{stopping.has(task.id) ? "Zatrzymuję…" : "Zatrzymaj"}</button></p>
          )}
          {!task && meta?.stopped && <p className="quiet">Zatrzymane. {agentId === "hub" ? "Żaden agent nie zaczął pracy." : "Ta odpowiedź może być niepełna."}</p>}
          {!task && meta && asks && others}
          {!task && meta && explaining === meta.runId && <BadForm runId={meta.runId} agentId={agentId} review={history.data?.find((r) => r.id === meta.runId)?.review} onSaved={() => { setExplaining(null); history.reload(); }} />}
          {!task && meta && (
            <footer>
              <span className="seg" role="group" aria-label="Twoja ocena">
                <button type="button" aria-pressed={markOf(meta.runId) === "good"} aria-label="Dobra odpowiedź" onClick={() => mark(meta.runId, "good")}>Dobra</button>
                <button type="button" className="bad" aria-pressed={markOf(meta.runId) === "bad"} aria-label="Zła odpowiedź" onClick={() => mark(meta.runId, "bad")}>Zła</button>
              </span>
              {may("admin") && <Link href={`/runs/${meta.runId}`}>Przebieg</Link>}
              {!asks && others && <details><summary>Zły agent?</summary>{others}</details>}
            </footer>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className={plot ? "talk with-panel" : "talk"}>
      <section className="chat" aria-label="Czat">
        <div className="messages" ref={list} onScroll={(e) => follow(e.currentTarget)}><div>
          {!messages.length && !exists && (
            <div className="welcome"><h1>Dzień dobry! W czym mogę pomóc?</h1><p>Napisz, czego potrzebujesz. Hub sam wybierze agenta.</p>
              <div className="row">{EXAMPLES.map((e) => <button type="button" className="round" key={e} onClick={() => void ask(e)}>{e}</button>)}</div></div>
          )}
          {messages.map(show)}
          {offline && <p className="problem">Hub nie odpowiada. Połączę się ponownie, gdy wróci.</p>}
          {problem && <p className="problem">{problem}</p>}
        </div></div>
        <form className="composer" onSubmit={submit}>
          <div className="composer-box"><textarea ref={input} aria-label="Wiadomość" rows={1} maxLength={4000} value={draft} placeholder="Napisz wiadomość…" onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(draft); } }} />
            <button type="submit" className="primary" disabled={!draft.trim() || sending}>Wyślij</button>
          </div>
          <div className="under"><span>Enter wysyła · Shift+Enter to nowa linia</span>
            <label>Agent: <select value={agent} onChange={(e) => setAgent(e.target.value as AgentId | "")}><option value="">wybierz automatycznie</option>{AGENT_IDS.map((a) => <option key={a} value={a}>{AGENT_NAMES[a]}</option>)}</select></label>
          </div>
        </form>
      </section>
      {plot && <ParcelPanel key={plot} agent={parcelAgent} id={parcelId ?? null} map={mapData} version={parcelState} busy={parcelBusy} onVariant={(parcel) => setVariants((v) => (v.parcel === parcel ? v : { ...v, parcel }))} onPick={(id) => void ask(`Pokaż działkę ${id}`, "parcel")} onOther={() => void ask("Chcę wybrać inną działkę", "parcel")}
        onClose={() => { setClosed(plot); setOpened(null); }} />}
    </div>
  );
}
