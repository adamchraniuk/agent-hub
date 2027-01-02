"use client";

import type { Say } from "language";
import { useSay } from "language/react";
import { generateId } from "ai";
import Link from "next/link";
import { type FormEvent, type ReactNode, type RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { api, messageOf, seconds, useApi } from "./api";
import { ArtifactWindow } from "./ArtifactWindow";
import { BadForm } from "./BadForm";
import { Fields, NorthdeskPart } from "./NorthdeskCards";
import { invoicesCardOf, isInvoicesPart } from "./invoicesCards";
import { AddFiles, pasteFiles, PickedFiles } from "./FilesField";
import { useDraft } from "./drafts";
import { mayDropFrame } from "./leaving";
import { InvoicesFrame } from "./InvoicesFrame";
import { PcCard } from "./PcCard";
import { PcWindow } from "./PcWindow";
import { ShopWindow } from "./ShopWindow";
import { PlotFrame } from "./PlotFrame";
import { PlotLine } from "./PlotLine";
import { Text } from "./Text";
import { TextCard } from "./TextCard";
import { TextWindow } from "./TextWindow";
import { type Files, useFiles } from "./useFiles";
import { useWindow } from "./useWindow";
import { useWho } from "./Who";
import { FIELD } from "./places";
import { useThings } from "./Things";
import { useKeep } from "./useKeep";
import { useTalk } from "./useTalk";
import type { Taken } from "pc-drawing";
import { isLostInPage } from "ui/browser";
import { Icon, useUnsaved } from "ui/react";
import type { SalesMessage, SalesPart } from "@/lib/agents/vendor/northdesk/salesChat";
import { AGENT_IDS, confirmedOrder, agentNames, type AgentId, type CardAct, linkTo, type HubMessage, type InvoicesView, type MapData, type PcBuildsData, type RunRecord, type TaskView, type TextData, type WaitingThing } from "@/lib/contract";
import { type AppAddress, type AppId, APPS, placeFor, plotsPlaceFor } from "@/lib/apps";
import { limitsOf } from "@/lib/files";
import { isWaiting, partKey, shopOf, type ShopTab } from "@/lib/northdeskShop";
import { fits } from "@/lib/router/rules";
import { activeAgent, filesOf, textOf, threadOf } from "@/lib/stream/thread";
import { Desk } from "./desk/Desk";
import { artifactIn, beforeAnswer } from "@/lib/textChanges";

const examplesIn = (say: Say) => [
  say("Potrzebuję 30 ryz papieru A4", "I need 30 reams of A4 paper"), say("Komputer do gier w 1440p do 9000 zł", "A gaming PC for 1440p, up to 9000 zł"), say("Znajdź działkę: Szczecin, Jagiellońska 1", "Find the plot: Szczecin, Jagiellońska 1"),
  say("Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?", "What is missing for Kwarcowa Piekarnia last month?"), say("Przetłumacz na angielski: Spotkanie przełożone na piątek", "Translate into Polish: The meeting has been moved to Friday"), say("Zamów 10 ryz papieru i złóż komputer do biura do 5000 zł", "Order 10 reams of paper and build an office PC up to 5000 zł"),
];
const decidedIn = (say: Say) => ({ rule: say("reguła", "rule"), model: "router", "rules-fallback": say("słowa kluczowe, router nie odpowiedział", "keywords, the router did not answer") });
type Mark = "good" | "bad";
const answerAbout = (say: Say, title: string) => say(`Odpowiedź o: ${title}`, `The answer is about: ${title}`);

const waits = (message: HubMessage) => message.parts.some((p) => "state" in p && p.state === "approval-requested" && !p.approval.isAutomatic);
/** The answers after the last message of the user. Only these can be handed over or repeated. */
const latest = (messages: HubMessage[]) => new Set(messages.slice(messages.findLastIndex((m) => m.role === "user") + 1).map((m) => m.id));

/** What the window shows. `key` makes it anew for a plot, and for Invoices shows the view again. */
type Shown = { key: string } & ({ plot: { id: string | null; map?: MapData; variant?: number } } | { view: InvoicesView; title: string } | { builds: PcBuildsData } | { text: TextData; answer: string; picked?: number } | { shop: ShopTab; request?: string });
/** A screen of an agent stands in a frame. The hub draws the others itself. */
const placeOf = (shown: Shown | null) => (!shown ? "none" : "builds" in shown ? "builds" : "text" in shown ? "text" : "shop" in shown ? "shop" : "frame");

interface Props {
  id: string;
  /** False until the first message creates the conversation in the hub. */
  exists: boolean;
  /** The title of the conversation, on top of its paper. */
  head: ReactNode;
  parcelAgent: string;
  invoicesAgent: string;
  onChanged: () => void;
  /** The chat stands beside an app, and each message is for its agent. `onShow` leads its screen to what an answer is about, `asker` sends a question from that screen, and `about` is the project that it shows. */
  app?: { id: AppId; onShow: (to: Pick<AppAddress, "place" | "view">) => void; asker: RefObject<(text: string) => Promise<boolean>>; about?: { id: string; title: string; variant: number } };
}

export function Chat({ id, exists, head, parcelAgent, invoicesAgent, onChanged, app }: Props) {
  const say = useSay();
  const names = agentNames(say);
  const decided = decidedIn(say);
  /** The place for what was just done on the desk. */
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  const [agent, setAgent] = useState<AgentId | "">("");
  const [variants, setVariants] = useState<{ pc?: { card: string; name: string }; parcel?: { key: string; at: number } }>({});
  const [shown, setShown] = useState<Shown | null>(null);
  /** The last card at the time of a question asked in the window. The window follows only the answer to that. */
  const followed = useRef<number | null>(null);
  /** A plot picked on the map, maybe while the agent still finishes its answer. */
  const [picked, setPicked] = useState<string | null>(null);
  const { keep, said: saidOfKept, forget } = useKeep("invoices");
  const { may } = useWho();
  const [explaining, setExplaining] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark | null>>({});
  /** The person asks without the project that stands beside. Another project is asked about again. */
  const [apart, setApart] = useState<string | null>(null);
  const project = app?.about?.id;
  useEffect(() => setApart(null), [project]);
  const about = apart === project ? undefined : app?.about;
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  /** The cards with a decision on its way. The card in the chat and the one in the window share it. */
  const [deciding, setDeciding] = useState<ReadonlySet<string>>(new Set());
  const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const { place, narrow, open: openWindow, move, close } = useWindow(!!shown, input);
  const pinned = useRef(true);
  const lastTop = useRef(0);
  const { messages, tasks, offline, connect } = useTalk(id, exists);
  const begun = exists || messages.length > 0;
  const [draft, setDraft] = useDraft(id, begun, app?.id);
  const history = useApi<RunRecord[]>(exists ? `/api/runs?conversation=${encodeURIComponent(id)}` : null);

  /** An answer written again has a new run, and its card is a new one. */
  const cardOf = (messageId: string, approvalId: string) => `${messageId} ${messages.find((m) => m.id === messageId)?.metadata?.runId} ${approvalId}`;
  const taskOf = (message: HubMessage): TaskView | undefined => tasks.find((t) => t.messageId === message.id);
  const recent = latest(messages);
  const pcMessage = messages.findLast((m) => m.parts.some((p) => p.type === "data-pcBuilds"));
  const pcCard = pcMessage && `${pcMessage.id}${pcMessage.metadata?.runId}`;
  const pcVariant = variants.pc?.card === pcCard ? variants.pc?.name : undefined;
  const shopThread = useMemo(() => threadOf(messages, "northdesk") as unknown as SalesMessage[], [messages]);
  const shop = useMemo(() => shopOf(shopThread), [shopThread]);
  const forWindow = messages.flatMap((m) => m.parts.flatMap((p, i): Shown[] => {
    const key = `${m.id}${i}`;
    if (p.type === "data-parcel") return [{ key: p.data.parcelId, plot: { id: p.data.parcelId } }];
    if (p.type === "data-map") return [{ key, plot: { id: null, map: p.data } }];
    if (p.type === "data-pcBuilds") return p.data.cards?.length ? [{ key, builds: p.data }] : [];
    if (p.type === "data-text") return [{ key, text: p.data, answer: m.id }];
    if (p.type.startsWith("tool-")) return shop.cards.flatMap(({ key: own, tab }) => ("toolCallId" in p && own === partKey(m, p) ? [{ key: own, shop: tab }] : []));
    return isInvoicesPart(p) ? [{ key, view: p.data.view, title: answerAbout(say, invoicesCardOf(p).titleOf(p.data)) }] : [];
  }));
  /** Builds and texts are asked about only in their own window, so in another one they do not take its place. */
  const followable = forWindow.filter((one) => placeOf(one) === placeOf(shown));
  const cards = followable.length;
  const newest = followable.at(-1);
  const lastBuilds = forWindow.findLast((one) => "builds" in one);
  const lastText = forWindow.findLast((one) => "text" in one);
  const lastPlot = forWindow.findLast((one) => "plot" in one);
  const plot = shown && "plot" in shown ? shown : null;
  const invoices = shown && "view" in shown ? shown : null;
  const builds = shown && "builds" in shown ? shown : null;
  const text = shown && "text" in shown ? shown : null;
  const shopping = shown && "shop" in shown ? shown : null;
  const textAnswer = useMemo(() => messages.find((m) => m.id === text?.answer), [messages, text?.answer]);
  const textBefore = useMemo(() => (textAnswer ? beforeAnswer(messages, textAnswer) : null), [messages, textAnswer]);
  /** The agent changes the last plot of the conversation, and the window may show an earlier one. */
  const plotIsCurrent = plot?.key === lastPlot?.key;
  /** Another plot or another agent has a frame of its own, and the one that is there goes away. So do the typed quantities, and the choices in a text. */
  const takesFrame = (next: Shown) => text ? !("text" in next) || next.key !== text.key || next.picked !== text.picked : !!shown && placeOf(shown) === "shop" ? placeOf(next) !== "shop" : !!shown && placeOf(shown) === "frame" && (placeOf(next) !== "frame" || "plot" in shown !== "plot" in next || ("plot" in next && next.key !== shown.key));
  const show = (next: Shown) => {
    if (takesFrame(next) && !mayDropFrame(say)) return;
    followed.current = null;
    setShown(next);
    openWindow();
  };
  /** Each click is a new key, so that the window shows the Invoice also when the user has gone elsewhere in it. */
  const showInvoices = (card: string, view: InvoicesView, title: string) => app?.id === "invoices" ? app.onShow(placeFor(view)) : show({ key: `${card} ${generateId()}`, view, title });
  const { ask: askWaiting } = useThings().waiting;
  const openWaiting = ({ id, title, company, opens }: WaitingThing) => {
    if ("view" in opens) showInvoices(id, opens.view, [title, company].filter(Boolean).join(" · "));
    if ("plot" in opens) show({ key: opens.plot, plot: { id: opens.plot, variant: opens.variant } });
  };
  useEffect(() => {
    if (!place) followed.current = null;
    if (followed.current === null || !newest || followed.current === cards) return;
    followed.current = null;
    if (!takesFrame(newest) || !isLostInPage()) setShown(newest);
  }, [cards, place]);
  const shownInvoices = invoices?.key;
  useEffect(forget, [shownInvoices]);
  // Each new or finished answer of an agent makes the window load its data again.
  const work = (agentId: AgentId) => {
    const task = tasks.find((t) => t.agentId === agentId);
    const own = messages.filter((m) => m.metadata?.agentId === agentId);
    return {
      busy: !!task,
      version: own.map((m) => `${m.metadata!.runId}${m.parts.length}${taskOf(m) ? "…" : ""}`).join(),
      note: task?.note ?? own.findLast((m) => m.parts.some((p) => p.type === "text"))?.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).at(-1)?.replaceAll("**", "") ?? "",
    };
  };
  const parcelWork = work("parcel");
  const parcelBusy = parcelWork.busy;
  const running = tasks.map((t) => `${t.id}${t.agentId}`).join();
  useEffect(() => { if (messages.length) onChanged(); }, [running, messages.length]);
  useEffect(() => { if (!running) setStopping(new Set()); }, [running]);

  const pcWork = work("pc-builder");
  const textWork = work("writing");
  const shopWork = work("northdesk");
  const showShop = (tab: ShopTab, request?: string) => show({ key: "shop", shop: tab, request });
  const textIsCurrent = !!text && !text.picked && text.key === lastText?.key;
  /** Grows when the person drops their choices in a text, which then begins anew. */
  const [dropped, setDropped] = useState(0);
  const askAboutText = async (words: string) => {
    const isLost = isLostInPage();
    if (isLost && !mayDropFrame(say)) return false;
    const sent = await ask(words, "writing", undefined, true);
    if (sent && isLost) setDropped((n) => n + 1);
    return sent;
  };
  const saveText = (words: string, data: Record<string, unknown>) => ask(words, "writing", undefined, true, { agentId: "writing", data });
  const choose = (name: string) => setVariants((v) => ({ ...v, pc: { card: pcCard!, name } }));
  const invoicesWork = work("invoices");
  const allFiles = useFiles(place !== "full" || !!invoices);
  const files = app ? { ...allFiles, offers: allFiles.offers.filter(({ agentId }) => agentId === APPS[app.id].agent) } : allFiles;
  useUnsaved(files.picked.length > 0, true);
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
  const ask = async (text: string, chosen?: AgentId, added?: Files, inWindow = false, button?: CardAct, fromAnswer = false) => {
    if ((!text.trim() && !added?.ready) || sending) return false;
    pinned.current = true;
    followed.current = inWindow ? cards : null;
    setSending(true);
    const own = text === draft;
    const agentId = chosen ?? (app ? APPS[app.id].agent : agent || undefined);
    // A button of an answer is about what the answer was about, and the page may show another project by now.
    const shownPlot = agentId === "parcel" && !inWindow && !fromAnswer ? about : undefined;
    const refs = added?.ready ? await added.pass({ chosen: agentId, worded: fits(text), present: place && plot ? "parcel" : activeAgent(messages) }) : [];
    if (added?.ready && !refs.length) {
      setSending(false);
      return false;
    }
    const sent = await act(() => api("/api/chat", { method: "POST", body: { id, text: text.trim(), files: refs, act: button, app: app && agentId === APPS[app.id].agent ? app.id : undefined, context: { agentId, pcVariant, plot: shownPlot?.id, parcelVariant: shownPlot ? shownPlot.variant : variants.parcel && variants.parcel.key === lastPlot?.key ? variants.parcel.at : 0, parcelOpen: !!place && !!plot && plotIsCurrent } } }));
    if (sent && own) setDraft("");
    if (sent) added?.sent(refs);
    setSending(false);
    return sent;
  };
  useImperativeHandle(app?.asker, () => (text: string) => ask(text));
  useEffect(() => {
    if (!picked || parcelBusy || sending) return;
    setPicked(null);
    void ask(say(`Pokaż działkę ${picked}`, `Show plot ${picked}`), "parcel", undefined, true);
  }, [picked, parcelBusy, sending]);
  const takeBudget = ({ label, better, ...taken }: Taken & { label: string; better: boolean }) => ask(better ? say(`Weź lepszy zestaw w budżecie ${label} zamiast „${taken.name}”`, `Take the better build for ${label} in place of “${taken.name}”`) : say(`Weź budżet ${label} dla zestawu „${taken.name}”`, `Take the budget of ${label} for the build “${taken.name}”`), "pc-builder", undefined, true, { agentId: "pc-builder", data: { take: "budget", ...taken } });
  const decide = async (messageId: string, approvalId: string, approved: boolean) => {
    pinned.current = true;
    const card = cardOf(messageId, approvalId);
    if (deciding.has(card)) return;
    setDeciding((all) => new Set(all).add(card));
    if (!(await act(() => api("/api/decisions", { method: "POST", body: { conversationId: id, messageId, approvalId, approved } })))) setDeciding((all) => new Set([...all].filter((one) => one !== card)));
  };
  const decisionOf = (messageId: string, approvalId: string) => ({ sending: deciding.has(cardOf(messageId, approvalId)), decide: (approved: boolean) => void decide(messageId, approvalId, approved) });
  const lostIn = (message: HubMessage | undefined) => !!message && !taskOf(message) && (!!message.metadata?.stopped || message.parts.some((p) => p.type === "data-problem"));
  const again = (runId: string, agentId?: AgentId) => act(() => api(`/api/runs/${encodeURIComponent(runId)}/again`, { method: "POST", body: { agentId } }));
  const halt = async (task: TaskView) => {
    setStopping((all) => new Set(all).add(task.id));
    if (!(await act(() => api(`/api/runs/${encodeURIComponent(task.id)}/stop`, { method: "POST" })))) setStopping(new Set());
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(draft, undefined, files); };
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
    const watch = new ResizeObserver(() => { if (pinned.current && !box.querySelector(".start")) box.scrollTop = box.scrollHeight; });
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
    const repeatable = open && !confirmedOrder(message);
    if (p.type === "text") return p.text.trim() ? <div key={i} className="bubble"><Text text={p.text} /></div> : null;
    if (p.type === "data-problem") return <p key={i} className="problem">{p.data.text}{repeatable && message.metadata && <> <button type="button" className="txt" onClick={() => void again(message.metadata!.runId)}>{say("Spróbuj ponownie", "Try again")}</button></>}</p>;
    if (p.type === "data-pcBuilds") return <PcCard key={i} data={p.data} chosen={pcVariant} onChoose={message.id === pcMessage?.id ? choose : undefined} onOpen={() => show({ key: `${message.id}${i}`, builds: p.data })} />;
    if (isInvoicesPart(p)) {
      const key = `${message.id}${i}`;
      const { Card, titleOf } = invoicesCardOf(p);
      return <Card key={i} data={p.data} chat={{ onShow: (view) => showInvoices(key, view, answerAbout(say, titleOf(p.data))) }} />;
    }
    if (p.type === "data-text") return <TextCard key={i} data={p.data} onOpen={() => show({ key: `${message.id}${i}`, text: p.data, answer: message.id })} />;
    if (p.type === "data-artifact") return p.data.id ? <p key={i} className="quiet">{say("Artefakt:", "Artifact:")} <Link href={`/artifacts/${p.data.id}?v=${p.data.version}`}>{p.data.name}</Link>{!linkTo[p.data.kind] && ` · v${p.data.version}`}</p> : null;
    if (p.type === "data-parcel") return <PlotLine key={i} data={p.data} onOpen={app?.id === "plots" ? () => app.onShow(plotsPlaceFor({ parcel: p.data.parcelId })) : p.data.parcelId === lastPlot?.key ? () => show(lastPlot) : undefined} />;
    if (p.type === "data-map") return (
      <div key={i} className="card plot-line"><span><strong>{say("Mapa działek", "Map of plots")}</strong><small>{p.data.label || say("cała Polska", "the whole of Poland")}</small></span>{`${message.id}${i}` === lastPlot?.key && <button type="button" className="main" onClick={() => app?.id === "plots" ? app.onShow(plotsPlaceFor({ at: p.data.at ? [...p.data.at, p.data.zoom].join(",") : undefined })) : show(lastPlot)}>{say("Otwórz mapę", "Open the map")}</button>}</div>
    );
    if (p.type === "data-choices") return <div key={i} className="row">{p.data.map((c) => <button type="button" className="round" key={c.send} disabled={!open} onClick={() => void ask(c.send, c.agentId ?? (message.metadata?.agentId === "hub" ? undefined : message.metadata?.agentId), undefined, false, undefined, true)}>{c.label}</button>)}</div>;
    if (p.type.startsWith("tool-")) {
      const thread = threadOf(messages, "northdesk", message.id) as unknown as SalesMessage[];
      return <NorthdeskPart key={i} part={p as unknown as SalesPart} message={message as unknown as SalesMessage} thread={thread} shop={shop} lost={lostIn(message)} decisionOf={(approvalId) => decisionOf(message.id, approvalId)} onOpen={showShop} />;
    }
    if (p.type === "data-route" || p.type === "step-start" || p.type === "data-status") return null;
    return <Fields key={i} title={p.type} value={p} />;
  };

  const drawn = (message: HubMessage) => {
    if (message.role === "user") return <article key={message.id} className="message user">{textOf(message) && <div className="bubble"><Text text={textOf(message)} /></div>}{filesOf(message).length > 0 && <ul className="sent-files" aria-label={say("Wysłane pliki", "Sent files")}>{filesOf(message).map(({ id, name }) => <li key={id}>{name}</li>)}</ul>}</article>;
    const meta = message.metadata;
    const agentId = meta?.agentId ?? "hub";
    const decision = message.parts.find((p) => p.type === "data-route")?.data;
    const task = taskOf(message);
    /** The hub needs the user to point to an agent. */
    const asks = agentId === "hub" && decision?.decision !== "self" && decision?.decision !== "none";
    const others = !app && recent.has(message.id) && !filesOf(messages.findLast((m) => m.role === "user")).length && !waits(message) && !confirmedOrder(message) && <div className="row">{AGENT_IDS.filter((a) => a !== agentId).map((a) => <button type="button" key={a} className="round" onClick={() => void again(meta!.runId, a)}>{names[a]}</button>)}</div>;
    return (
      <article key={message.id} className={`message agent-${agentId}`} aria-label={names[agentId]}>
        <div className="parts">
          <p className="by"><i className="avatar" aria-hidden="true">{agentId === "hub" ? "A" : names[agentId][0]}</i><strong>{names[agentId]}</strong>{decision && <span title={decision.reason}>{decision.decision === "handoff" ? `${decision.reason} · ` : ""}{decided[decision.by]}{decision.by === "rule" ? "" : ` ${seconds(decision.ms)}`}</span>}</p>
          {meta?.continued && <p className="quiet">{agentId === "parcel" ? say("Pracujesz dalej na tej działce. Napisz, co zmienić.", "You go on with this plot. Write what to change.") : agentId === "invoices" && message.parts.some((p) => p.type === "data-companyMessage") ? say("Zaczynasz od tekstu tej wersji, a sprawy pochodzą z obecnych faktur. W oknie jest obecny stan wiadomości.", "You go on from the words of this version, and the matters come from the current invoices. The window has the message as it is now.") : agentId === "invoices" ? say("Firma i miesiąc są ustawione jak w tym raporcie. Pytania i nowy raport korzystają z obecnych faktur.", "The company and the month are set as in this report. Questions and a new report use the current invoices.") : say("Od tej wersji zaczynasz. Napisz, co zmienić.", "You go on from this version. Write what to change.")}</p>}
          {meta?.asked && <p className="quiet">{say("Sprawa: „", "Matter: “")}{meta.asked}”</p>}
          {message.parts.map((p, i) => part(message, p, i))}
          {task && (
            <p className="bubble typing" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span>{task.note}
              <button type="button" className="txt" disabled={stopping.has(task.id)} aria-label={say(`Zatrzymaj: ${names[agentId]}`, `Stop: ${names[agentId]}`)} onClick={() => void halt(task)}>{stopping.has(task.id) ? say("Zatrzymuję…", "Stopping…") : say("Zatrzymaj", "Stop")}</button></p>
          )}
          {!task && meta?.stopped && <p className="quiet">{say("Zatrzymane.", "Stopped.")} {agentId === "hub" ? say("Żaden agent nie zaczął pracy.", "No agent began to work.") : say("Ta odpowiedź może być niepełna.", "This answer may be incomplete.")}</p>}
          {!task && meta && asks && others}
          {!task && meta && explaining === meta.runId && <BadForm runId={meta.runId} agentId={agentId} review={history.data?.find((r) => r.id === meta.runId)?.review} onSaved={() => { setExplaining(null); history.reload(); }} />}
          {!task && meta && !meta.continued && (
            <footer>
              <span className="rate" role="group" aria-label={say("Twoja ocena", "Your mark")}>
                <button type="button" className="txt" aria-pressed={markOf(meta.runId) === "good"} onClick={() => mark(meta.runId, "good")}>{say("Dobra odpowiedź", "Good answer")}</button>
                <button type="button" className="txt bad" aria-pressed={markOf(meta.runId) === "bad"} onClick={() => mark(meta.runId, "bad")}>{say("Zła odpowiedź", "Bad answer")}</button>
              </span>
              {may("admin") && <Link href={`/runs/${meta.runId}`}>{say("Przebieg", "Run")}</Link>}
              {!asks && others && <details><summary>{say("Zły agent?", "Wrong agent?")}</summary>{others}</details>}
            </footer>
          )}
        </div>
      </article>
    );
  };

  const inWindow = { place, narrow, problem, onPlace: move, onClose: close, dropping: files.over };
  return (
    <div className={`talk ${files.over ? "dropping" : ""}`}>
      <section className="chat" aria-label={say("Czat", "Chat")}>
        <div className={begun ? "paper" : app ? "bare" : "blank"}>{head}<div className="messages" ref={list} onScroll={(e) => follow(e.currentTarget)}><div>
          {!begun && !app && (
            <Desk examples={examplesIn(say)} onAsk={(example) => void ask(example)} onOpen={openWaiting} strip={strip} />
          )}
          {messages.map(drawn)}
          {offline && <p className="problem">{say("Hub nie odpowiada. Połączę się ponownie, gdy wróci.", "The hub does not answer. The page will connect again when it is back.")}</p>}
          {problem && <p className="problem">{problem}</p>}
        </div></div></div>
        <div className="done" role="status" ref={setStrip} />
        <form className="composer" onSubmit={submit}>
          {app && !begun && problem && <p className="problem" role="alert">{problem}</p>}
          <PickedFiles files={files} onTaker={(taker) => void ask(draft, taker, files)} />
          {app?.about && <p className="subject">{about
            ? <><span>{say("Dotyczy:", "About:")} <b>{about.title}</b></span><button type="button" aria-label={say(`Zapytaj bez projektu: ${about.title}`, `Ask without the project: ${about.title}`)} title={say("Zapytaj bez tego projektu", "Ask without this project")} onClick={() => { setApart(about.id); input.current?.focus(); }}><Icon name="close" /></button></>
            : <button type="button" className="txt" onClick={() => { setApart(null); input.current?.focus(); }}>{say(`Zapytaj o: ${app.about.title}`, `Ask about: ${app.about.title}`)}</button>}</p>}
          <div className="composer-box"><AddFiles files={files} /><textarea ref={input} id={FIELD} aria-label={say("Wiadomość", "Message")} rows={1} maxLength={4000} value={draft} placeholder={!app ? say("Napisz wiadomość…", "Write a message…") : begun ? say("Pisz dalej w tej rozmowie…", "Go on in this conversation…") : `${say(APPS[app.id].ask.pl, APPS[app.id].ask.en)}…`} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(draft, undefined, files); } }} onPaste={pasteFiles(files)} />
            <button type="submit" className="main" disabled={(!draft.trim() && !files.ready) || sending}>{say("Wyślij", "Send")}</button>
          </div>
          <div className="under"><span>{say("Enter wysyła · Shift+Enter to nowa linia", "Enter sends · Shift+Enter makes a new line")}{!files.picked.length && files.offers.length > 0 && <span className="limits"> · {say("Pliki", "Files")}: {limitsOf(say, ...files.offers)}</span>}</span>
            {!app && <label>Agent: <select value={agent} onChange={(e) => setAgent(e.target.value as AgentId | "")}><option value="">{say("wybierz automatycznie", "choose automatically")}</option>{AGENT_IDS.map((a) => <option key={a} value={a}>{names[a]}</option>)}</select></label>}
          </div>
        </form>
      </section>
      {plot && (
        <ArtifactWindow key="window" {...inWindow} name={say("Okno działki", "Plot window")} title={plot.plot.id ? say(`Działka ${plot.plot.id}`, `Plot ${plot.plot.id}`) : say("Wybierz działkę", "Choose a plot")}
          tools={plot.plot.id && plotIsCurrent && <button type="button" disabled={parcelBusy} onClick={() => void ask(say("Chcę wybrać inną działkę", "I want to choose another plot"), "parcel", undefined, true)}>{say("Inna działka", "Another plot")}</button>}
          field={say("Co zmienić", "What to change")} example={say("Napisz, co zmienić, np. więcej kwiatów przy tarasie", "Write what to change, e.g. more flowers by the terrace")} note={parcelWork.note} onAsk={(text) => ask(text, "parcel", undefined, true)}
          instead={!lastPlot && plot.plot.id ? <p>{say("W tej rozmowie nie było jeszcze mowy o tej działce.", "This conversation has not been about this plot yet.")} <button type="button" disabled={parcelBusy || sending} onClick={() => setPicked(plot.plot.id)}>{say("Zapytaj o nią", "Ask about it")}</button></p> : !plotIsCurrent && lastPlot && <p>{say("Rozmowa dotyczy już innej działki.", "The conversation is about another plot now.")} <button type="button" onClick={() => show(lastPlot)}>{say("Pokaż ją", "Show it")}</button></p>}>
          <PlotFrame key={plot.key} agent={parcelAgent} id={plot.plot.id} map={plot.plot.map} variant={plot.plot.variant} version={parcelWork.version} busy={parcelBusy} onVariant={(at) => setVariants((v) => (v.parcel?.key === plot.key && v.parcel.at === at ? v : { ...v, parcel: { key: plot.key, at } }))} onPick={setPicked} onChanged={() => askWaiting()} onEscape={close} />
        </ArtifactWindow>
      )}
      {builds && (
        <ArtifactWindow key="window" {...inWindow} name={say("Okno zestawów", "Builds window")} title={say(`Komputer: ${builds.builds.summary ?? ""}`, `Computer: ${builds.builds.summary ?? ""}`)}
          field={say("Co zmienić", "What to change")} example={say("Napisz, co zmienić, np. mniejsza obudowa albo tańsza karta", "Write what to change, e.g. a smaller case or a cheaper card")} note={pcWork.note} onAsk={(text) => ask(text, "pc-builder", undefined, true)}
          instead={lastBuilds && builds.key !== lastBuilds.key && <p>{say("W rozmowie są już nowsze zestawy.", "The conversation has newer builds now.")} <button type="button" onClick={() => show(lastBuilds)}>{say("Pokaż je", "Show them")}</button></p>}>
          <div className="pane"><PcWindow id={builds.key} data={builds.builds} {...(pcMessage && builds.key.startsWith(pcMessage.id) && { chosen: pcVariant, onChoose: choose, onTake: takeBudget })} busy={pcWork.busy || sending} /></div>
        </ArtifactWindow>
      )}
      {text && (
        <ArtifactWindow key="window" {...inWindow} name={say("Okno tekstu", "Text window")} title={text.picked ? say(`Tekst, wersja ${text.picked}`, `Text, version ${text.picked}`) : text.text.title}
          field={say("Co zrobić z tekstem", "What to do with the text")} example={say("Np. a teraz po angielsku", "E.g. now in English")} note={textWork.note} onAsk={askAboutText}
          instead={!textIsCurrent && lastText && <p>{say("Agent pracuje na ostatnim tekście z rozmowy.", "The agent works on the last text of the conversation.")} <button type="button" onClick={() => show(lastText)}>{say("Pokaż go", "Show it")}</button></p>}>
          <div className="pane"><TextWindow key={`${text.key} ${dropped}`} data={text.text} artifact={textAnswer && artifactIn(textAnswer)} before={textBefore} picked={text.picked} onPick={(picked) => { if (mayDropFrame(say)) setShown({ ...text, picked }); }}
            onAsk={textIsCurrent ? askAboutText : undefined} onSave={textIsCurrent ? saveText : undefined} busy={textWork.busy || sending} answered={textWork.version} /></div>
        </ArtifactWindow>
      )}
      {shopping && (
        <ArtifactWindow key="window" {...inWindow} name={say("Okno zamówienia", "Order window")} title={say("Artykuły biurowe z Northdesk, ceny netto", "Office supplies from Northdesk, net prices")}
          field={say("Zapytaj o produkty albo zamówienie", "Ask about products or an order")} example={say("Np. czy macie zamiennik tonera?", "E.g. do you have a substitute for the toner?")} note={shop.order && isWaiting(shop.order.part) ? say("Zamówienie czeka na Twoją decyzję.", "The order waits for your decision.") : shopWork.note} onAsk={(text) => ask(text, "northdesk", undefined, true)}>
          <ShopWindow shop={shop} thread={shopThread} tab={shopping.shop} request={shopping.request} onTab={showShop} busy={shopWork.busy || sending} lost={lostIn(messages.find((m) => m.id === shop.order?.messageId))} decisionOf={decisionOf} onAsk={(text) => ask(text, "northdesk", undefined, true)} />
        </ArtifactWindow>
      )}
      {invoices && (
        <ArtifactWindow key="window" {...inWindow} name={say("Okno faktur", "Invoices window")} title={invoices.title}
          field={say("Zapytaj o faktury", "Ask about the invoices")} example={say("Zapytaj, np. jakie są koszty według kategorii?", "Ask, e.g. what are the costs by category?")} said={saidOfKept} note={invoicesWork.note} files={files.offers.some(({ agentId }) => agentId === "invoices") || files.picked.length ? files : undefined} onAsk={(text) => ask(text, "invoices", files, true)}>
          <InvoicesFrame key="invoices" agent={invoicesAgent} showing={{ key: invoices.key, view: invoices.view }} version={invoicesWork.version} busy={invoicesWork.busy} onKeep={keep} onAsk={(text) => ask(text, "invoices")} onEscape={close} onChanged={() => askWaiting()} />
        </ArtifactWindow>
      )}
    </div>
  );
}
