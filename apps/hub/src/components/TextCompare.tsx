"use client";

import { useSay } from "language/react";
import { type ReactNode, useMemo, useState } from "react";
import type { TextBefore, TextData } from "@/lib/contract";
import { beforeChanges, type Piece, wordsIn } from "@/lib/textChanges";
import { CopyText, Lacking } from "./TextCard";

type View = "changes" | "both" | "ready";

function Marked({ pieces, side }: { pieces: Piece[]; side?: "before" | "after" }) {
  const say = useSay();
  return pieces.map((piece, i) => {
    if (typeof piece === "string") return piece;
    if (piece.blocked) return <mark key={i} title={piece.blocked}>{piece.before}<span className="vh"> ({say("zmiana pominięta", "change left out")})</span></mark>;
    return <span key={i}>{side !== "after" && piece.before && <del>{piece.before}</del>}{side !== "before" && piece.after && <ins>{piece.after}</ins>}</span>;
  });
}

interface Props {
  data: TextData;
  /** Null when nothing says what the text was before. Undefined while the hub still looks for it. */
  before: TextBefore | null | undefined;
  /** More beside the text, such as its versions. */
  children?: ReactNode;
}

/** A text of the agent beside what it was before, with the reasons of the changes. */
export function TextCompare({ data, before, children }: Props) {
  const say = useSay();
  const [chosen, setChosen] = useState<View>("changes");
  const pieces = useMemo(() => {
    const found = before?.exact ? beforeChanges(before.text, data) : null;
    return found?.text === before?.text ? found?.pieces : undefined;
  }, [before, data]);
  const views: [View, string][] = [...(pieces ? [["changes", say("Różnice", "Differences")] as [View, string]] : []), ...(before ? [["both", say("Obok siebie", "Side by side")] as [View, string]] : []), ["ready", say("Gotowy tekst", "Finished text")]];
  const view = views.some(([one]) => one === chosen) ? chosen : views[0]![0];
  const blocked = data.changes.filter((c) => c.blocked);
  const made = data.changes.filter((c) => !c.blocked);
  /** The word before an added sign: a lone comma in the list would not say where it goes. */
  const wordBefore = (change: Piece) => {
    const earlier = pieces?.[pieces.indexOf(change) - 1];
    return typeof earlier === "string" ? /\S+\s*$/.exec(earlier)?.[0] : undefined;
  };
  const nothing = pieces && !data.changes.length;
  return (
    <div className="text-compare">
      <section className="text-main" aria-label={data.title}>
        <div className="row">
          {views.length > 1 && <span className="seg" role="group" aria-label={say("Widok", "View")}>{views.map(([one, name]) => <button type="button" key={one} aria-pressed={one === view} onClick={() => setChosen(one)}>{name}</button>)}</span>}
          <span className="push" /><CopyText text={data.result} />
        </div>
        {view === "both" && before ? (
          <div className="both">
            <section><h3>{before.exact ? say("Przed", "Before") : say("Twoja wiadomość", "Your message")}</h3><p className="prose">{pieces ? <Marked pieces={pieces} side="before" /> : before.text}</p></section>
            <section><h3>{data.title}</h3><p className="prose">{pieces ? <Marked pieces={pieces} side="after" /> : data.result}</p></section>
          </div>
        ) : <p className="prose">{view === "changes" && pieces ? <Marked pieces={pieces} /> : data.result}</p>}
        {view !== "ready" && made.length > 0 && pieces && <p className="quiet"><del>{say("przekreślone", "crossed out")}</del> {say("usunięte", "removed")}, <ins>{say("podkreślone", "underlined")}</ins> {say("dodane", "added")}</p>}
        <p className="quiet">{say("Słowa:", "Words:")} {wordsIn(data.result)}{before?.exact && `, ${say("wcześniej", "before")} ${wordsIn(before.text)}`}</p>
        {before === null && <p className="quiet">{say("Nie ma już rozmowy, w której powstał ten tekst, więc nie widać, jaki był wcześniej.", "The conversation in which this text was made is gone, so what it was before cannot be shown.")}</p>}
      </section>
      <aside>
        <section aria-label={say("Co i dlaczego", "What and why")}>
          <h3>{say("Co i dlaczego", "What and why")}</h3>
          <Lacking warnings={data.warnings} />
          {data.changes.length > 0 && <ul className="why">{[...blocked, ...made].map((c, i) => (
            <li key={i} className={c.blocked ? "issue" : ""}><span>{c.before ? <><del>{c.before}</del> </> : wordBefore(c)}{c.after && <ins>{c.after}</ins>}</span>{c.reason && <small>{c.reason}</small>}{c.blocked && <strong>{c.blocked}</strong>}</li>
          ))}</ul>}
          {data.notes && <p className="remark"><strong>{say("Uwaga:", "Note:")}</strong> {data.notes}</p>}
          {!data.changes.length && !data.notes && !data.warnings.length && <p className="quiet">{nothing ? say("Agent nic nie zmienił.", "The agent changed nothing.") : say("Agent nie ma uwag.", "The agent has no remarks.")}</p>}
        </section>
        {children}
      </aside>
    </div>
  );
}
