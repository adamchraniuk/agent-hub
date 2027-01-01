"use client";

import { localeOf, type Say, spoken } from "language";
import { useSay } from "language/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { agentNames, type WaitingThing } from "@/lib/contract";
import { folded } from "@/lib/waiting/order";
import { dated } from "../api";
import { useThings } from "../Things";
import { TrailLink } from "../TrailLink";
import { useWaiting } from "./useWaiting";

const SHOWN = 6;
const RECENT = 4;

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
  /** Grows when something was done in the window beside the desk. */
  changes: number;
}

/** What waits for the person, from the hub and the agents. Nothing is decided here: a button opens the place of the decision. */
export function Desk({ examples, onAsk, onOpen, changes }: Props) {
  const say = useSay();
  const { talks, artifacts, foundWaiting } = useThings();
  const { things, complete, asking, silent, retry } = useWaiting(changes, () => { talks.reload(); artifacts.reload(); });
  useEffect(() => { foundWaiting(complete ? things.length : null); });
  const [all, setAll] = useState(false);
  useEffect(() => { if (artifacts.data) artifacts.reload(); }, []);
  const recent = (artifacts.data ?? []).filter(({ kind }) => kind === "pcBuilds" || kind === "text").slice(0, RECENT);
  const isNew = talks.data?.length === 0 && artifacts.data?.length === 0;
  const begins = isNew && !things.length;
  const [unfolded, setUnfolded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const { rows, rest } = unfolded ? { rows: things, rest: [] } : folded(things);
  const listed = all ? rows : rows.slice(0, SHOWN);
  const firstShown = useRef("");
  useEffect(() => { if (unfolded) list.current?.querySelector<HTMLElement>(`[data-thing="${CSS.escape(firstShown.current)}"] button`)?.focus(); }, [unfolded]);
  const unfold = () => { firstShown.current = rest[0]!.id; setUnfolded(true); setAll(true); };
  const heading = things.length ? (complete ? waitingWords(say, things.length) : say("Czeka na Ciebie", "Waiting for you"))
    : begins ? say("Od czego zaczniemy?", "Where do we start?")
    : complete ? say("Nic na Ciebie nie czeka", "Nothing waits for you")
    : say("Biurko", "Desk");
  const asks = <div className="examples">{examples.map((e) => <button type="button" key={e} onClick={() => onAsk(e)}>{e}</button>)}</div>;
  return (
    <div className="start">
      <header>
        <h1>{heading}</h1>
        <p>{things.length ? new Date().toLocaleDateString(localeOf(spoken()), { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : say("Napisz, czego potrzebujesz. Hub sam wybierze agenta.", "Write what you need. The hub chooses the agent.")}</p>
        {asking && !begins && <p role="status">{say("Sprawdzam, co na Ciebie czeka…", "Checking what waits for you…")}</p>}
      </header>
      {things.length > 0 && <ul className="things" ref={list} aria-label={say("Co na Ciebie czeka", "What waits for you")}>{listed.map((thing) => (thing === rest[0]
        ? <Thing key="rest" thing={{ id: "rest", kind: "plot", title: say(`Złamane zasady: kolejne działki (${rest.length})`, `Broken rules: more plots (${rest.length})`), company: "", detail: "", amount: "", action: say("Pokaż je", "Show them"), many: rest.length }} onOpen={unfold} />
        : <Thing key={`${thing.kind} ${thing.id}`} thing={thing} onOpen={() => onOpen(thing)} />))}</ul>}
      {(rows.length > SHOWN || unfolded) && (
        <button type="button" className="more" aria-expanded={all} onClick={() => { setAll(!all); setUnfolded(false); }}>{all ? say("Pokaż mniej", "Show fewer") : complete && !rest.length ? say(`Pokaż wszystkie (${things.length})`, `Show all (${things.length})`) : say("Pokaż wszystkie", "Show all")}</button>
      )}
      {silent.map(({ source, hasOld, asking }) => (
        <div className="silent" role="status" key={source}>
          <p>{source === "hub" ? say("Hub nie odpowiada.", "The hub does not answer.") : say(`Agent „${agentNames(say)[source]}” nie odpowiada.`, `The agent “${agentNames(say)[source]}” does not answer.`)} {hasOld ? say("Widać stan sprzed chwili.", "What you see is from a moment ago.") : say("Nie wiem, czy coś tam czeka.", "I do not know whether something waits there.")}</p>
          <button type="button" disabled={asking} onClick={() => retry(source)}>{asking ? say("Pytam…", "Asking…") : say("Spróbuj ponownie", "Try again")}</button>
        </div>
      ))}
      {recent.length > 0 && (
        <section className="recent" aria-label={say("Ostatnio", "Recently")}>
          <h2>{say("Ostatnio", "Recently")}</h2>
          <ul>{recent.map(({ id, name, kind, updatedAt }) => <li key={id}><Link href={`/artifacts/${encodeURIComponent(id)}`}><b>{name}</b><small>{kind === "text" ? say("Tekst", "Text") : say("Komputer", "Computer")} · {dated(updatedAt)}</small></Link></li>)}</ul>
        </section>
      )}
      {!things.length ? (begins || complete || silent.length > 0) && asks : <details><summary>{say("Przykłady", "Examples")}</summary>{asks}</details>}
    </div>
  );
}

function Thing({ thing, onOpen }: { thing: Omit<WaitingThing, "opens" | "since"> & Partial<Pick<WaitingThing, "opens">>; onOpen: () => void }) {
  const { kind, title, company, detail, amount, action, many, invoice, opens } = thing;
  const id = useId();
  const [heading, button] = [`${id}-title`, `${id}-do`];
  return (
    <li className={`thing ${kind}`} data-thing={thing.id} aria-labelledby={heading}>
      <div className={many > 1 ? "look pile" : "look"} aria-hidden="true"><div className="sheet"><small>{company || (kind === "import" ? "?" : "")}</small>{amount ? <b><span>{amount}</span></b> : many > 1 ? <b>{many}</b> : <i />}<i /><i /></div></div>
      <div className="about">
        <h2 id={heading}>{title}</h2>
        <p>{company && <strong>{company}</strong>}{company && (detail || amount) && " · "}{[detail, amount].filter(Boolean).join(" · ")}</p>
        <div className="row">
          {opens && "conversation" in opens
            ? <Link id={button} className="button main" aria-labelledby={`${button} ${heading}`} href={`/?c=${encodeURIComponent(opens.conversation)}`}>{action}</Link>
            : <button type="button" id={button} className="main" aria-labelledby={`${button} ${heading}`} onClick={onOpen}>{action}</button>}
          {invoice && <TrailLink kind="invoice" id={invoice} />}
        </div>
      </div>
    </li>
  );
}
