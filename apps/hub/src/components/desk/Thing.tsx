import { useSay } from "language/react";
import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { MAX_REASON, type WaitingThing } from "@/lib/contract";
import { type AppId, APPS } from "@/lib/apps";
import type { Row } from "@/lib/waiting/order";
import { useAppCount } from "../AppPlaces";
import { TrailLink } from "../TrailLink";
import { Later } from "./Later";
import { counted, titleOf, wholeOf } from "./words";

/** More names than this do not help to choose. */
const NAMES = 3;

interface Props extends Pick<Row, "things" | "pile" | "app"> {
  onOpen: (thing: WaitingThing) => void;
  /** Shows each thing of a pile in a row of its own. */
  onApart: () => void;
  onLater: (until: string) => void;
  /** True when it is closed. */
  onFine: (reason: string) => Promise<boolean>;
}

/** One row: a thing, or a pile of things that are alike. */
export function Thing({ things, pile, app, onOpen, onApart, onLater, onFine }: Props) {
  const say = useSay();
  const first = things[0]!;
  const { kind, company, amount, action, invoice, opens, alike, fine } = first;
  const names = things.slice(0, NAMES).flatMap(({ alike }) => alike?.name ?? []).join(", ") + (things.length > NAMES ? say(` i inne: ${things.length - NAMES}`, ` and others: ${things.length - NAMES}`) : "");
  const title = titleOf(say, { things, pile });
  const detail = !pile ? [first.detail, amount] : pile === "plots" ? [] : [alike!.detail, names];
  const many = pile ? things.length : first.many;
  const id = useId();
  const [heading, button] = [`${id}-title`, `${id}-do`];
  const [closing, setClosing] = useState(false);
  const asks = useRef<HTMLButtonElement>(null);
  const cancel = () => { setClosing(false); requestAnimationFrame(() => asks.current?.focus()); };
  const rest = detail.filter(Boolean).join(" · ");
  return (
    <li className={`thing ${kind}`} data-thing={first.id} aria-labelledby={heading}>
      <div className={many > 1 ? "look pile" : "look"} aria-hidden="true"><div className="sheet"><small>{company || (kind === "import" ? "?" : "")}</small>{amount && !pile ? <b><span>{amount}</span></b> : many > 1 ? <b>{counted(say, kind, many)}</b> : <i />}<i /><i /></div></div>
      <div className="about">
        <h2 id={heading}>{title}</h2>
        <p>{company && <strong>{company}</strong>}{company && rest && " · "}{rest}</p>
        {closing ? <Reasons of={heading} ready={fine!.reasons} onFine={onFine} onCancel={cancel} /> : (
          <div className="row">
            {pile === "plots" ? <button type="button" id={button} className="main" aria-labelledby={`${button} ${heading}`} onClick={onApart}>{say("Pokaż je", "Show them")}</button>
              : pile ? <button type="button" id={button} className="main" aria-labelledby={`${button} ${heading}`} onClick={() => onOpen(wholeOf(say, { things, pile }))}>{say("Przejrzyj po kolei", "Go one by one")}</button>
              : "conversation" in opens ? <Link id={button} className="button main" aria-labelledby={`${button} ${heading}`} href={`/?c=${encodeURIComponent(opens.conversation)}`}>{action}</Link>
              : <button type="button" id={button} className="main" aria-labelledby={`${button} ${heading}`} onClick={() => onOpen(first)}>{action}</button>}
            {pile === "alike" && <button type="button" className="quieter" aria-describedby={heading} onClick={onApart}>{say("Rozwiń", "Unfold")}</button>}
            {!pile && fine && <button ref={asks} type="button" className="quieter" aria-describedby={heading} onClick={() => setClosing(true)}>{say("W porządku…", "Fine…")}</button>}
            <Later of={heading} isOrder={kind === "order"} onLater={onLater} />
            {!pile && invoice && <TrailLink kind="invoice" id={invoice} />}
          </div>
        )}
        {app && <WayTo app={app} />}
      </div>
    </li>
  );
}

/** From the first matter of an app to all of them. The number is the one that the app has in the column. */
export function WayTo({ app }: { app: AppId }) {
  const say = useSay();
  const matters = useAppCount()(app);
  const { go } = APPS[app];
  return <Link className="way-to" href={`/apps/${app}`}>{say(go.pl, go.en)}{matters ? ` (${matters})` : ""}</Link>;
}

function Reasons({ of, ready, onFine, onCancel }: { of: string; ready: string[]; onFine: (reason: string) => Promise<boolean>; onCancel: () => void }) {
  const say = useSay();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  useUnsaved(own.trim() !== "");
  useEffect(() => {
    form.current!.querySelector<HTMLElement>("button, input")!.focus();
    form.current!.scrollIntoView({ block: "nearest" });
  }, []);
  const close = async (reason: string) => {
    if (busy) return;
    setBusy(true);
    if (!(await onFine(reason))) setBusy(false);
  };
  const save = (event: FormEvent) => { event.preventDefault(); void close(own.trim()); };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };
  return (
    <form ref={form} className="reasons" aria-labelledby={`${id} ${of}`} onSubmit={save} onKeyDown={escape}>
      <p id={id}>{say("Dlaczego to jest w porządku?", "Why is this fine?")}</p>
      {ready.map((reason) => <button type="button" key={reason} aria-disabled={busy} onClick={() => void close(reason)}>{reason}</button>)}
      <div className="own">
        <input required maxLength={MAX_REASON} pattern=".*\S.*" autoComplete="off" aria-label={say("Własny powód", "Your own reason")} placeholder={ready.length ? say("Inny powód", "Another reason") : say("Napisz powód", "Write the reason")} value={own} onChange={({ target }) => setOwn(target.value)} />
        <button type="submit" className="main" aria-disabled={busy}>{say("Zapisz", "Save")}</button>
      </div>
      <button type="button" className="txt" onClick={onCancel}>{say("Anuluj", "Cancel")}</button>
    </form>
  );
}
