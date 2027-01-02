"use client";

import { localeOf, type Say, spoken } from "language";
import { useSay } from "language/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "ui/react";
import { APPS } from "@/lib/apps";
import { agentNames, type WaitingThing } from "@/lib/contract";
import { deskOf, type Row, rowsByDay } from "@/lib/waiting/order";
import { dated, messageOf } from "../api";
import { useAppCount } from "../AppPlaces";
import { useThings } from "../Things";
import { Aside } from "./Aside";
import { Thing, WayTo } from "./Thing";
import { dayOf, saidOf, wholeOf } from "./words";

const SHOWN = 6;
const RECENT = 4;
/** A tab that comes back gives both a focus and a visible page. */
const TWICE_MS = 1000;

function waitingWords(say: Say, count: number): string {
  const form = new Intl.PluralRules(localeOf(spoken())).select(count);
  if (count === 1) return say("Czeka na Ciebie jedna rzecz", "One thing waits for you");
  return say(form === "few" ? `Czekają na Ciebie ${count} rzeczy` : `Czeka na Ciebie ${count} rzeczy`, `${count} things wait for you`);
}

interface Props {
  examples: string[];
  onAsk: (example: string) => void;
  /** Shows the place of the decision in the window. */
  onOpen: (thing: WaitingThing) => void;
  /** Where to say what was done. It is outside the list, so that it covers no row. */
  strip: HTMLElement | null;
}
/** What the person has just done here, until they close it or do the next thing. */
interface Done { text: string; reason?: string; things: WaitingThing[]; undo: () => Promise<void> }

/** What waits for the person, from the hub and the agents. Here a thing may be put off or closed as fine. Each other decision is made in its own place, which a button opens. */
export function Desk({ examples, onAsk, onOpen, strip }: Props) {
  const say = useSay();
  const { talks, artifacts, waiting } = useThings();
  const { mine, asked, later, apps, complete, asking, silent, retry, settle, putOff } = waiting;
  useEffect(() => { waiting.askOnce(); if (artifacts.data) artifacts.reload(); }, []);
  const comeBack = useRef(() => {});
  comeBack.current = () => { waiting.ask(); talks.reload(); artifacts.reload(); };
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < TWICE_MS) return;
      last = Date.now();
      comeBack.current();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, []);

  const countIn = useAppCount();
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<Done | null>(null);
  const [problem, setProblem] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** Where the focus goes: to a thing, or to the place of a row that went away. */
  const [goTo, setGoTo] = useState<{ to: string | number } | null>(null);
  const recent = (artifacts.data ?? []).filter(({ kind }) => kind === "pcBuilds" || kind === "text").slice(0, RECENT);
  const isNew = talks.data?.length === 0 && artifacts.data?.length === 0;
  const begins = isNew && !mine.length && !asked.length && !later.length;
  const { rows, count, matters } = deskOf(mine, apps, opened);
  const listed = all ? rows : rows.slice(0, SHOWN);
  useEffect(() => {
    if (!goTo) return;
    const { to } = goTo;
    const items = [...(list.current?.children ?? [])] as HTMLElement[];
    const item = typeof to === "number" ? items[Math.min(to, items.length - 1)] : items.find(({ dataset }) => dataset.thing === to);
    (item?.querySelector<HTMLElement>(".row .main") ?? title.current)?.focus();
  }, [goTo]);

  const open = (key: string, things: WaitingThing[]) => { setGoTo({ to: things[0]!.id }); setOpened(new Set([...opened, key])); setAll(true); };
  /** The row goes away, so the next one gets the focus. */
  const change = async (at: number | string, work: () => Promise<void>, next: Done | null) => {
    try {
      await work();
      setGoTo({ to: at });
      setProblem("");
      setDone(next);
      return true;
    } catch (error) {
      setProblem(messageOf(error));
      return false;
    }
  };
  const awayFrom = (at: number, row: Row) => (until: string) => void change(at, () => putOff(row.things, until), { text: say(`Odłożone: ${saidOf(say, row)}. Wróci ${dayOf(until)}.`, `Put off: ${saidOf(say, row)}. It comes back on ${dayOf(until)}.`), things: row.things, undo: () => putOff(row.things, null) });
  const fine = (at: number, thing: WaitingThing) => (reason: string) => change(at, () => settle(thing, reason), { text: say(`Oznaczono jako w porządku: ${saidOf(say, { things: [thing] })}.`, `Marked as fine: ${saidOf(say, { things: [thing] })}.`), reason, things: [thing], undo: () => settle(thing, null) });

  const heading = mine.length ? (complete ? waitingWords(say, count) : say("Czeka na Ciebie", "Waiting for you"))
    : begins ? say("Od czego zaczniemy?", "Where do we start?")
    : complete ? say("Nic na Ciebie nie czeka", "Nothing waits for you")
    : say("Biurko", "Desk");
  const asks = <div className="examples">{examples.map((e) => <button type="button" key={e} onClick={() => onAsk(e)}>{e}</button>)}</div>;
  return (
    <div className="start">
      <header>
        <h1 ref={title} tabIndex={-1}>{heading}</h1>
        <p>{mine.length ? new Date().toLocaleDateString(localeOf(spoken()), { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : say("Napisz, czego potrzebujesz. Hub sam wybierze agenta.", "Write what you need. The hub chooses the agent.")}</p>
        {asking && !begins && <p role="status">{say("Sprawdzam, co na Ciebie czeka…", "Checking what waits for you…")}</p>}
      </header>
      {strip && done && createPortal(
        <p><span>{done.text}{done.reason && <> <q>{done.reason}</q></>}</span>
          <button type="button" className="txt" onClick={() => void change(done.things[0]!.id, done.undo, null)}>{say("Cofnij", "Undo")}</button>
          <button type="button" className="shut" aria-label={say("Zamknij", "Close")} onClick={() => { setDone(null); title.current?.focus({ preventScroll: true }); }}><Icon name="close" /></button></p>, strip)}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {listed.length > 0 && <ul className="things" ref={list} aria-label={say("Co na Ciebie czeka", "What waits for you")}>{listed.map((row, at) => {
        const { key, things, pile, app } = row;
        return <Thing key={key} things={things} pile={pile} app={app} onOpen={onOpen} onApart={() => open(key, things)} onLater={awayFrom(at, row)} onFine={fine(at, things[0]!)} />;
      })}</ul>}
      {(rows.length > SHOWN || opened.size > 0) && (
        <button type="button" className="more" aria-expanded={all} onClick={() => { setAll(!all); setOpened(new Set()); }}>{all ? say("Pokaż mniej", "Show fewer") : complete ? say(`Pokaż wszystkie (${rows.length})`, `Show all (${rows.length})`) : say("Pokaż wszystkie", "Show all")}</button>
      )}
      {silent.map(({ source, hasOld, asking }) => (
        <div className="silent" role="status" key={source}>
          <p>{source === "hub" ? say("Hub nie odpowiada.", "The hub does not answer.") : say(`Agent „${agentNames(say)[source]}” nie odpowiada.`, `The agent “${agentNames(say)[source]}” does not answer.`)} {hasOld ? say("Widać stan sprzed chwili.", "What you see is from a moment ago.") : say("Nie wiem, czy coś tam czeka.", "I do not know whether something waits there.")}</p>
          <button type="button" disabled={asking} onClick={() => retry(source)}>{asking ? say("Pytam…", "Asking…") : say("Spróbuj ponownie", "Try again")}</button>
        </div>
      ))}
      <Aside title={say("Czeka na odpowiedź firmy", "Waits for an answer of the company")} rows={rowsByDay(asked, ({ answer }) => answer!.until)} when={({ answer }) => say(`wysłano ${dayOf(answer!.asked)}, wróci ${dayOf(answer!.until)}`, `sent on ${dayOf(answer!.asked)}, comes back on ${dayOf(answer!.until)}`)}
        does={({ things, pile }) => (pile ? say("Przejrzyj po kolei", "Go one by one") : things[0]!.action)} onDo={(row) => onOpen(wholeOf(say, row))} />
      <Aside title={say("Odłożone", "Put off")} rows={rowsByDay(later, ({ later }) => later!.until)} when={({ kind, later }) => say(`wróci ${dayOf(later!.until)}${kind === "order" ? ", niewysłane" : ""}`, `comes back on ${dayOf(later!.until)}${kind === "order" ? ", not sent" : ""}`)}
        does={() => say("Przywróć", "Bring back")} onDo={({ things }) => void change(things[0]!.id, () => putOff(things, null), null)} />
      {apps.map(({ app }) => {
        const [there, here] = [countIn(app) ?? 0, matters.get(app) ?? 0];
        const { name } = APPS[app];
        return there > here && (
          <div className="elsewhere" key={app}>
            {!here && <WayTo app={app} />}
            <p>{say(`Przy aplikacji ${name.pl} jest ${there}, bo liczą się tam też sprawy odłożone, czekające na odpowiedź firmy i te z niewysłanych wiadomości.`, `The app ${name.en} says ${there}, because it also counts what was put off, what waits for an answer of a company, and what is in messages that are not sent.`)}</p>
          </div>
        );
      })}
      {recent.length > 0 && (
        <section className="recent" aria-label={say("Ostatnio", "Recently")}>
          <h2>{say("Ostatnio", "Recently")}</h2>
          <ul>{recent.map(({ id, name, kind, updatedAt }) => <li key={id}><Link href={`/artifacts/${encodeURIComponent(id)}`}><b>{name}</b><small>{kind === "text" ? say("Tekst", "Text") : say("Komputer", "Computer")} · {dated(updatedAt)}</small></Link></li>)}</ul>
        </section>
      )}
      {!mine.length ? (begins || complete || silent.length > 0) && asks : <details><summary>{say("Przykłady", "Examples")}</summary>{asks}</details>}
    </div>
  );
}
