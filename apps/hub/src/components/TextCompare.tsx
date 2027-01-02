"use client";

import { useSay } from "language/react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import type { TextBefore, TextData } from "@/lib/contract";
import { type Change, correctionOf, type Piece, textWith, wordsIn } from "@/lib/textChanges";
import { CopyText, Lacking } from "./TextCard";
import { CorrectedSheet, ownWords, Reasons } from "./TextSheet";

type View = "changes" | "both" | "ready";
/** How many kept words the message names. */
const NAMED = 4;

function Marked({ pieces, left, side }: { pieces: Piece[]; left: ReadonlySet<Change>; side: "before" | "after" }) {
  return pieces.map((piece, i) => {
    if (typeof piece === "string") return piece;
    if (piece.blocked || left.has(piece)) return piece.before;
    return side === "before" ? piece.before && <del key={i}>{piece.before}</del> : piece.after && <ins key={i}>{piece.after}</ins>;
  });
}

interface Props {
  data: TextData;
  /** Null when nothing says what the text was before. Undefined while the hub still looks for it. */
  before: TextBefore | null | undefined;
  /** Sends the choice of the person to the agent, with the words for the conversation. Missing where the agent works on another text. */
  onSave?: (words: string, act: Record<string, unknown>) => Promise<boolean>;
  /** Asks the agent's model for another version. */
  onAsk?: (words: string) => unknown;
  /** The agent works now. */
  busy?: boolean;
  /** Another value means that the agent has answered. */
  answered?: string;
  /** More under the text, such as its versions. */
  children?: ReactNode;
}

/** A text of the agent as an editor's correction: each fix is taken or left, and the person copies or saves what is on the page. */
export function TextCompare({ data, before, onSave, onAsk, busy = false, answered, children }: Props) {
  const say = useSay();
  const cost = useId();
  const [chosen, setChosen] = useState<View>("changes");
  const saved = useMemo(() => new Set(data.changes.filter((c) => c.left)), [data]);
  const [left, setLeft] = useState<ReadonlySet<Change>>(saved);
  const [saving, setSaving] = useState(false);
  const isChanged = left.size !== saved.size || [...left].some((c) => !saved.has(c));
  useUnsaved(isChanged && !saving);
  const askedAt = useRef(answered);
  // A new version has a window of its own. This one is still here only when the agent did not make it. Until its answer nothing can be chosen, so that the answer replaces no newer choice.
  useEffect(() => { if (!busy && answered !== askedAt.current) setSaving(false); }, [busy, answered]);

  const pieces = useMemo(() => correctionOf(data, before)?.pieces, [before, data]);
  const now = pieces ? textWith(pieces, left) : data.result;
  const views: [View, string][] = [...(pieces ? [["changes", say("Korekta", "Correction")] as [View, string]] : []), ...(before ? [["both", say("Obok siebie", "Side by side")] as [View, string]] : []), ["ready", say("Gotowy tekst", "Finished text")]];
  const view = views.some(([one]) => one === chosen) ? chosen : views[0]![0];
  const open = data.changes.filter((c) => !c.blocked);
  const turn = (change: Change) => setLeft((all) => { const next = new Set(all); if (!next.delete(change)) next.add(change); return next; });
  const save = async () => {
    const kept = data.changes.filter((c) => left.has(c));
    const words = kept.slice(0, NAMED).map((c) => { const own = ownWords(say, c); return own.length > 60 ? `${own.slice(0, 60)}…` : own; }).join(", ");
    const more = kept.length - NAMED;
    askedAt.current = answered;
    setSaving(true);
    const sent = await onSave!(
      !kept.length ? say("Zapisz tę wersję ze wszystkimi poprawkami.", "Save this version with all the fixes.") : say(`Zapisz tę wersję. Zostaw moje: ${words}${more > 0 ? ` i jeszcze ${more}` : ""}.`, `Save this version. Keep mine: ${words}${more > 0 ? ` and ${more} more` : ""}.`),
      { of: data.source!.id, left: kept.map((c) => data.changes.indexOf(c)) },
    );
    if (!sent) setSaving(false);
  };
  const isLost = data.changes.length > 0 && !pieces && before !== undefined;

  return (
    <div className="text-compare">
      <header>
        {pieces && <div className="lead"><h3 role="status">{open.length ? say(`Przyjęte poprawki: ${open.length - left.size} z ${open.length}`, `Fixes taken: ${open.length - left.size} of ${open.length}`) : data.changes.length ? say(`Poprawki pominięte: ${data.changes.length}`, `Fixes left out: ${data.changes.length}`) : say("Agent nic nie zmienił", "The agent changed nothing")}</h3>
          {view === "changes" && open.length > 0 && <p>{say("Przekreślone są Twoje słowa, a obok stoi poprawka. Kliknij ją, żeby zostawić swoje. Drugie kliknięcie znów ją przyjmuje.", "Your words are crossed out, with the fix beside them. Click it to keep yours. A second click takes the fix again.")}</p>}</div>}
        {views.length > 1 && <span className="seg" role="group" aria-label={say("Widok", "View")}>{views.map(([one, name]) => <button type="button" key={one} aria-pressed={one === view} onClick={() => setChosen(one)}>{name}</button>)}</span>}
      </header>
      {onAsk && (
        <div className="what-if" role="group" aria-label={say("A gdyby napisać", "What if it were")}>
          <b aria-hidden="true">{say("A gdyby napisać", "What if it were")}</b>
          <button type="button" disabled={busy} aria-describedby={cost} onClick={() => onAsk(say("Napisz to krócej", "Write it shorter"))}>{say("Krócej", "Shorter")}</button>
          <button type="button" disabled={busy} aria-describedby={cost} onClick={() => onAsk(say("Napisz to oficjalnie", "Write it formally"))}>{say("Oficjalnie", "More formal")}</button>
          <small id={cost}>{say("Napisze to model i powstanie nowa wersja. Ta zostanie bez zmian.", "The model writes it as a new version. This one stays as it is.")}</small>
        </div>
      )}
      <Lacking warnings={data.warnings} />
      {view === "changes" && pieces ? <CorrectedSheet title={data.title} pieces={pieces} changes={data.changes} left={left} onTurn={turn} isFixed={saving} />
        : view === "both" && before ? (
          <div className="both">
            <section className="doc manuscript"><h3>{before.exact ? say("Przed", "Before") : say("Twoja wiadomość", "Your message")}</h3><p className="prose">{pieces ? <Marked pieces={pieces} left={left} side="before" /> : before.text}</p></section>
            <section className="doc manuscript"><h3>{data.title}</h3><p className="prose">{pieces ? <Marked pieces={pieces} left={left} side="after" /> : now}</p></section>
          </div>
        ) : <div className="doc manuscript"><p className="prose">{now}</p></div>}
      {before === undefined && <p className="quiet" role="status">{say("Sprawdzam, jaki był ten tekst wcześniej…", "Looking for what this text was before…")}</p>}
      {before === null && <p className="quiet">{say("Nie ma już rozmowy, w której powstał ten tekst. Nie wiadomo, jaki był wcześniej, więc widać tylko gotowy.", "The conversation in which this text was made is gone. Nobody knows what it was before, so only the finished one is shown.")}</p>}
      {before && isLost && <p className="quiet">{say("Nie da się pokazać na pewno, gdzie stoją poprawki, więc nie można ich tu zostawić.", "The places of the fixes cannot be shown for certain, so they cannot be left here.")}</p>}
      {isLost && <Reasons changes={data.changes} />}
      {data.notes && <p className="remark"><strong>{say("Uwaga:", "Note:")}</strong> {data.notes}</p>}
      <footer>
        <p className="quiet">{say("Słowa:", "Words:")} {wordsIn(now)}{before?.exact && wordsIn(before.text) !== wordsIn(now) && `, ${say("wcześniej", "before")} ${wordsIn(before.text)}`}</p>
        {isChanged && !(onSave && data.source) && <p>{data.source
          ? say("Zapisać wybór można tylko w ostatnim tekście rozmowy. Ten tekst skopiuj albo otwórz w Artefaktach.", "A choice can be saved only in the last text of the conversation. Copy this text, or open it in Artifacts.")
          : say("Ten tekst powstał, zanim agent umiał zapisać wybór. Skopiuj go albo popraw jeszcze raz.", "This text was made before the agent could save a choice. Copy it, or correct it again.")}</p>}
        <div className="row">
          {isChanged && <button type="button" className="txt" disabled={saving} onClick={() => setLeft(saved)}>{say("Cofnij wybór", "Undo the choice")}</button>}
          <CopyText text={now} isMain={!isChanged} />
          {isChanged && onSave && data.source && <button type="button" className="main" disabled={busy || saving} onClick={() => void save()}>{saving ? say("Zapisuję…", "Saving…") : say("Zapisz tę wersję", "Save this version")}</button>}
        </div>
      </footer>
      {children && <div className="text-more">{children}</div>}
    </div>
  );
}
