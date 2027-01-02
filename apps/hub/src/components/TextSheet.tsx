"use client";

import type { Say } from "language";
import { useSay } from "language/react";
import { type KeyboardEvent, useRef, useState } from "react";
import { useMargin } from "ui/react";
import type { Change, Piece } from "@/lib/textChanges";

/** A space and a new line cannot be seen, so they are named. */
const seen = (say: Say, text: string) => (text.trim() ? text : text.includes("\n") ? say("nowy wiersz", "a new line") : say("spacja", "a space"));
const quoted = (say: Say, text: string) => (text.trim() ? say(`„${text.trim()}”`, `“${text.trim()}”`) : seen(say, text));
const inWords = (say: Say, { before, after }: Change) => (!before ? say(`dodane ${quoted(say, after)}`, `added ${quoted(say, after)}`) : !after ? say(`usunięte ${quoted(say, before)}`, `removed ${quoted(say, before)}`) : say(`${quoted(say, before)} na ${quoted(say, after)}`, `${quoted(say, before)} to ${quoted(say, after)}`));
const offered = (say: Say, { before, after }: Change) => (!before ? say(`dodać ${quoted(say, after)}`, `add ${quoted(say, after)}`) : !after ? say("usunąć", "remove it") : quoted(say, after));
/** What the person keeps, for the message in the conversation and for the buttons. */
export const ownWords = (say: Say, change: Change) => (change.before ? quoted(say, change.before) : say(`bez ${quoted(say, change.after)}`, `no ${quoted(say, change.after)}`));

/** The word before an added sign: a lone comma in a note would not say where it goes. */
function wordBefore(pieces: Piece[], change: Change): string {
  const earlier = pieces[pieces.indexOf(change) - 1];
  return (typeof earlier === "string" && /\S+\s*$/.exec(earlier)?.[0]) || "";
}

interface Props {
  title: string;
  pieces: Piece[];
  changes: Change[];
  left: ReadonlySet<Change>;
  onTurn: (change: Change) => void;
  /** The choice is on its way to the agent. */
  isFixed: boolean;
}

/** The text on a page with each fix in its place, and the reasons in the margin. */
export function CorrectedSheet({ title, pieces, changes, left, onTurn, isFixed }: Props) {
  const say = useSay();
  const sheet = useRef<HTMLDivElement>(null);
  /** The place and its note light up together. */
  const [at, setAt] = useState<Change | null>(null);
  useMargin(sheet);
  const number = (change: Change) => changes.indexOf(change) + 1;
  const turn = (change: Change) => { if (!isFixed) onTurn(change); };
  const near = (change: Change) => ({ onMouseEnter: () => setAt(change), onMouseLeave: () => setAt(null), onFocus: () => setAt(change), onBlur: () => setAt(null) });
  const lit = (change: Change) => (change === at ? "lit" : "");
  const press = (change: Change) => (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    turn(change);
  };

  const place = (change: Change) => {
    if (change.blocked) return <mark key={number(change)} data-of={number(change)}>{change.before}<span className="vh"> ({say("zmiana pominięta", "change left out")})</span></mark>;
    const isLeft = left.has(change);
    return (
      // A real button cannot break between lines, and a fix may be a whole phrase.
      <span key={number(change)} role="button" tabIndex={0} data-of={number(change)} className={`fix ${!isLeft ? "" : change.before ? "mine" : "mine empty"} ${lit(change)}`} aria-disabled={isFixed} onClick={() => turn(change)} onKeyDown={press(change)} {...near(change)}
        aria-label={`${say("Poprawka", "Fix")} ${number(change)}: ${inWords(say, change)}. ${isLeft ? say("Zostaje Twoje", "Yours stays") : say("Przyjęta", "Taken")}.`}>
        {isLeft ? change.before : <>{change.before && <del>{change.before}</del>}{change.after && <ins>{change.after}</ins>}</>}
      </span>
    );
  };

  const note = (change: Change) => {
    const isLeft = left.has(change);
    const word = change.before ? "" : wordBefore(pieces, change);
    return (
      <li key={number(change)} data-note={number(change)} className={`margin ${change.blocked ? "stop" : isLeft ? "off" : ""} ${lit(change)}`} {...near(change)}>
        <h3>{change.blocked || isLeft ? word || seen(say, change.before) : <>{change.before ? <><del>{seen(say, change.before)}</del> </> : word}{change.after && <ins>{change.after.trim() ? change.after : seen(say, change.after)}</ins>}</>}</h3>
        {(change.blocked || isLeft) && <p>{say("Propozycja:", "Suggested:")} {offered(say, change)}</p>}
        {change.reason && <p>{change.reason}</p>}
        {change.blocked ? <p><strong>{change.blocked}</strong></p> : (
          <div className="row"><strong>{isLeft ? say("Zostaje Twoje.", "Yours stays.") : say("Przyjęta.", "Taken.")}</strong>
            <button type="button" className="txt" aria-disabled={isFixed} aria-label={isLeft ? `${say("Przyjmij", "Take it")}: ${inWords(say, change)}` : `${say("Zostaw moje", "Keep mine")}: ${ownWords(say, change)}`} onClick={() => turn(change)}>{isLeft ? say("Przyjmij", "Take it") : say("Zostaw moje", "Keep mine")}</button></div>
        )}
      </li>
    );
  };

  return (
    <div className="margined">
      <div ref={sheet} className="spread">
        <div className="doc manuscript">
          <p className="prose" aria-label={title} role="group">{pieces.map((piece) => (typeof piece === "string" ? piece : place(piece)))}</p>
          {changes.length > 0 && <ul data-notes aria-label={say("Poprawki i powody", "Fixes and reasons")}>{changes.map(note)}</ul>}
        </div>
        <svg aria-hidden="true"><path /><path /></svg>
      </div>
    </div>
  );
}

/** The changes of a text whose places nobody knows, so there is nothing to take or leave. */
export function Reasons({ changes }: { changes: Change[] }) {
  const say = useSay();
  return (
    <section className="reasons"><h3>{say("Co poprawiono i dlaczego", "What was corrected and why")}</h3>
      <ul>{changes.map((change, i) => (
        <li key={i} className={`doc ${change.blocked ? "stop" : ""}`}>{change.blocked ? <><h4>{seen(say, change.before)}</h4><p>{say("Propozycja:", "Suggested:")} {offered(say, change)}</p></> : <h4>{change.before && <><del>{seen(say, change.before)}</del> </>}{change.after && <ins>{seen(say, change.after)}</ins>}</h4>}{change.reason && <p>{change.reason}</p>}{change.blocked && <p><strong>{change.blocked}</strong></p>}</li>
      ))}</ul>
    </section>
  );
}
