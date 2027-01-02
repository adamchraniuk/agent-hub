"use client";

import { useSay } from "language/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ArtifactSaved, InvoicesView, Trail } from "@/lib/contract";
import { trailAddress, type TrailStart } from "@/lib/trail/address";
import { momentsOf, placesOf, VALUES, type ValueKind, withPart } from "@/lib/trail/moments";
import { api, messageOf, useApi } from "../api";
import { ArtifactWindow } from "../ArtifactWindow";
import { InvoicesFrame } from "../InvoicesFrame";
import { mayDropFrame } from "../leaving";
import { useThings } from "../Things";
import { useWindow } from "../useWindow";
import { Paper } from "./papers";
import { Stage, type StageHandle } from "./Stage";
import { nameOf, timeOf, wordsIn } from "./words";

/** On a smaller screen the whole trail would be too small to read. */
const WIDE = "(min-width: 1000px)";
const listen = (changed: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

export function TrailPage({ kind, id, invoicesAgent }: TrailStart & { invoicesAgent: string }) {
  const say = useSay();
  const router = useRouter();
  const { foundTrail } = useThings();
  const address = `/api${trailAddress({ kind, id })}`;
  const { data: trail, error, reload, set } = useApi<Trail>(address);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const wide = useSyncExternalStore(listen, () => matchMedia(WIDE).matches, () => true);
  const [chosenNear, setNear] = useState<boolean | null>(null);
  const near = chosenNear ?? !wide;
  const [wanted, setWanted] = useState<ValueKind>("amount");
  const [trial, setTrial] = useState(false);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState<{ title: string; view: InvoicesView } | null>(null);
  const stage = useRef<StageHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { open, close, move, place, narrow } = useWindow(!!shown, heading);

  const axis = useRef<HTMLOListElement>(null);
  const loaded = !!trail;
  useEffect(() => {
    const line = axis.current;
    if (!line) return;
    const keep = () => {
      const now = line.children[at];
      if (!now) return;
      const [box, one] = [line.getBoundingClientRect(), now.getBoundingClientRect()];
      if (one.left < box.left || one.right > box.right) line.scrollBy({ left: one.left - box.left - 16 });
    };
    keep();
    const watch = new ResizeObserver(keep);
    watch.observe(line);
    return () => watch.disconnect();
  }, [at, loaded]);

  const order = trail?.order;
  /** An Invoice with an order opens the address of the order, so that there are never two tabs of one trail. */
  const moves = kind === "invoice" && !!order;
  useEffect(() => { if (moves) router.replace(trailAddress({ kind: "order", id: order! })); }, [moves, order, router]);
  const moments = useMemo(() => (trail ? momentsOf(trail) : []), [trail]);
  const invoices = trail?.invoices ?? [];
  const number = invoices[0]?.number ?? "";
  const found = moments.length > 0 && !moves;
  useEffect(() => { if (found) foundTrail(`${kind}/${id}`, kind === "order" ? "" : number); }, [found, foundTrail, kind, id, number]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !place) reload();
    wasOpen.current = !!place;
  }, [place, reload]);

  if (!trail || moves) return <main className="trail empty">{error ? <p className="problem" role="alert">{error}</p> : <p>{say("Szukam nici…", "Looking for the trail…")}</p>}</main>;

  const again = async () => {
    setAsking(true);
    setProblem("");
    try {
      set(withPart(trail, await api<Trail>(`${address}?ask=${trail.silent.join(",")}`)));
    } catch (failure) { setProblem(messageOf(failure)); }
    setAsking(false);
  };
  const newTalk = async (text: string) => {
    if (!mayDropFrame(say)) return false;
    const talk = crypto.randomUUID();
    try {
      await api("/api/chat", { method: "POST", body: { id: talk, text: text.trim(), context: { agentId: "invoices" } } });
    } catch (failure) { setProblem(messageOf(failure)); return false; }
    router.push(`/?c=${encodeURIComponent(talk)}`);
    return true;
  };
  const show = (title: string, view: InvoicesView) => { setProblem(""); setShown({ title, view }); open(); };

  const silent = trail.silent.length > 0 && (
    <div className="silent" role="status">
      <p>{trail.silent.map((agent) => (agent === "northdesk" ? say("Northdesk nie odpowiada, więc stan zamówienia może być niepełny.", "Northdesk does not answer, so the state of the order may be incomplete.") : say("Agent faktur nie odpowiada, więc może brakować faktur, raportów i wiadomości.", "The invoices agent does not answer, so invoices, reports and messages may be missing."))).join(" ")}</p>
      <button type="button" disabled={asking} onClick={() => void again()}>{asking ? say("Pytam…", "Asking…") : say("Spróbuj ponownie", "Try again")}</button>
    </div>
  );
  const title = kind === "order" ? say(`Nić zamówienia ${id}`, `Trail of the order ${id}`) : number ? say(`Nić faktury ${number}`, `Trail of the invoice ${number}`) : say("Nić faktury", "Trail of an invoice");
  if (!moments.length) return <main className="trail empty"><h1>{title}</h1>{problem && <p className="problem" role="alert">{problem}</p>}{silent || <p>{say("Nie ma takiej nici.", "There is no such trail.")}</p>}</main>;

  const values = VALUES.map((value) => ({ value, places: placesOf(moments, value) })).filter(({ places }) => places.length);
  const followed = values.find(({ value }) => value === wanted) ?? values[0];
  const payable = invoices.find(({ ifPaid, state }) => ifPaid.length && state !== "rejected") ?? null;
  const paid = trial ? payable : null;
  const documentName = (moment: (typeof moments)[number]) => (moment.kind === "invoice" && moment.invoice.number ? `${nameOf(moment)} ${moment.invoice.number} (${moment.invoice.company})` : nameOf(moment));

  const why = () => {
    if (!followed) return say("W tych dokumentach nie ma wartości, za którą można iść.", "These documents have no value to follow.");
    const { value, places } = followed;
    const words = (one: (typeof places)[number]) => wordsIn(one.moment, value, invoices);
    const breaks = places.flatMap((one, i) => (one.same ? [] : [say(`Tu nić się urywa: ${documentName(one.moment)} ma „${words(one)}”, a wcześniej było „${words(places[i - 1]!)}”.`, `The thread breaks here: ${documentName(one.moment)} has “${words(one)}”, and before it was “${words(places[i - 1]!)}”.`)]));
    const names = places.map((one) => documentName(one.moment)).join(", ");
    const missing = value === "amount" && moments.some(({ kind }) => kind === "message") && !places.some(({ moment }) => moment.kind === "message") ? [say("W treści wiadomości nie ma dokładnie tej kwoty.", "The words of the message do not have exactly this amount.")] : [];
    return [...(breaks.length ? breaks : [places.length > 1 ? say(`Wszędzie to samo: ${names}.`, `The same everywhere: ${names}.`) : say(`Ta wartość jest tylko w jednym miejscu: ${names}.`, `This value is only in one place: ${names}.`)]), ...missing].join(" ");
  };
  const label = ({ value, places }: (typeof values)[number]) => {
    const words = wordsIn(places[0]!.moment, value, invoices);
    return value === "amount" ? say(`Kwota ${words}`, `Amount ${words}`) : value === "company" ? words : say(`Ilość: ${words}`, `Quantity: ${words}`);
  };

  return (
    <main className="trail">
      <div className="way">
      <header>
        <div><h1 ref={heading} tabIndex={-1}>{title}</h1><p>{say("Nić łączy miejsca, w których ta sama wartość przechodzi z dokumentu do dokumentu.", "The thread joins the places where one value goes from document to document.")}</p></div>
        {followed && <div className="follow" role="group" aria-label={say("Idź za wartością", "Follow a value")}><span aria-hidden="true">{say("Idź za:", "Follow:")}</span>{values.map((one) => <button type="button" key={one.value} aria-pressed={one.value === followed.value} onClick={() => setWanted(one.value)}>{label(one)}</button>)}</div>}
      </header>
      <p className="why" aria-live="polite">{why()}</p>
      {followed && <ol className="vh" aria-label={say("Droga tej wartości", "The way of this value")}>{followed.places.map((one) => <li key={one.moment.key}>{documentName(one.moment)}, {timeOf(one.moment.at)}: {wordsIn(one.moment, followed.value, invoices)}{!one.same && say(", inaczej niż wcześniej", ", not as before")}</li>)}</ol>}
      {problem && !place && <p className="problem" role="alert">{problem}</p>}
      {silent}
      <ol ref={axis} className="axis" aria-label={say("Momenty nici", "Moments of the trail")}>{moments.map((moment, i) => (
        <li key={moment.key}><button type="button" aria-current={i === at ? "step" : undefined} onClick={() => { setAt(i); if (!near) setNear(true); requestAnimationFrame(() => stage.current?.show(i)); }}><b>{nameOf(moment)}</b><span>{timeOf(moment.at)}</span></button></li>
      ))}</ol>
      <Stage ref={stage} near={near} value={followed?.value ?? "amount"} places={followed?.places ?? []} state={`${trial}`} at={at} onAt={setAt}
        papers={moments.map((moment) => ({ key: moment.key, name: documentName(moment), time: timeOf(moment.at), content: <Paper moment={moment} invoices={invoices} paid={paid} onOpen={show} /> }))} />
      </div>
      <footer>
        <div aria-live="polite">{trial && payable && <p className="trial"><strong>{say("Na próbę, nic się nie zapisało.", "A trial, nothing was saved.")}</strong> {say(`Tak byłoby, gdyby fakturę ${payable.number} zapłacono dziś. Sumy raportu są bez zmian.`, `This is how it would be if the invoice ${payable.number} were paid today. The sums in the report do not change.`)}</p>}</div>
        <div className="acts">
          <button type="button" onClick={() => setNear(!near)}>{near ? say("Pokaż całą nić", "Show the whole trail") : say("Pokaż z bliska", "Show it up close")}</button>
          {payable && <button type="button" className={trial ? "back-to" : undefined} onClick={() => setTrial(!trial)}>{trial ? say("Wróć do tego, co jest", "Back to what is") : say("A gdyby zapłacono dziś?", "What if it were paid today?")}</button>}
        </div>
      </footer>
      {shown && (
        <ArtifactWindow place={place} narrow={narrow} onPlace={move} onClose={close} backTo={say("Do nici", "To the trail")} dropping={false} name={say("Okno faktur", "Invoices window")} title={shown.title}
          field={say("Zapytaj o faktury", "Ask about the invoices")} example={say("Zapytaj, np. jakie są koszty według kategorii?", "Ask, e.g. what are the costs by category?")} note={say("Pytanie otworzy nową rozmowę.", "A question opens a new conversation.")} problem={problem} onAsk={newTalk}>
          <InvoicesFrame agent={invoicesAgent} showing={{ key: JSON.stringify(shown.view), view: shown.view }} version="" busy={false} onKeep={(made) => api<ArtifactSaved>("/api/artifacts", { method: "POST", body: { agentId: "invoices", ...made } }).catch((failure) => { setProblem(messageOf(failure)); return null; })} onAsk={newTalk} onEscape={close} />
        </ArtifactWindow>
      )}
    </main>
  );
}
