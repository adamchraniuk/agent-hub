"use client";

import { generateId } from "ai";
import { useSay } from "language/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "ui/react";
import { type AppAddress, addressIn, appAt, APPS, placeFor, placesOf, viewIn } from "@/lib/apps";
import type { InvoicesView } from "@/lib/contract";
import { Chat } from "./Chat";
import { InvoicesFrame } from "./InvoicesFrame";
import { mayDropFrame, mayDropTalk } from "./leaving";
import { AppPlaces } from "./AppPlaces";
import { FIELD } from "./places";
import { goInPage } from "./TalkLink";
import { useThings } from "./Things";
import { useKeep } from "./useKeep";
import { useNarrow } from "./useNarrow";
import { useOpenTalk } from "./useOpenTalk";
import { mayHaveChanged } from "./useWaiting";
import { writeAddress } from "./useWindow";

const { agent: AGENT, places: [{ id: FIRST }] } = APPS.invoices;
const screenOf = (at: AppAddress) => addressIn({ ...at, talk: null });
const now = () => appAt(location.pathname, new URLSearchParams(location.search));
const viewOf = ({ place, view }: AppAddress) => ({ ...view, ...(place !== FIRST && { tab: place }) });

/** The invoices as an app of the hub: their own screen on the whole page, and a conversation with their agent beside it. Only the hub writes the history, so the address always says what the screen shows. */
export function InvoicesApp({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  const say = useSay();
  const asked = appAt(usePathname(), useSearchParams());
  /** The address already names the next page while this one still stands. */
  const last = useRef(asked!);
  if (asked) last.current = asked;
  const at = last.current;
  const screen = screenOf(at);
  const narrow = useNarrow();
  const { talks, waiting } = useThings();
  const { keep, said, forget } = useKeep(AGENT);
  const { open, changed, title } = useOpenTalk(at.talk, (id) => addressIn({ ...(now() ?? at), talk: id }));

  const [showing, setShowing] = useState(() => ({ key: screen, view: viewOf(at) }));
  /** What the screen shows, by its own words or because the hub has told it. */
  const shown = useRef(screen);
  useEffect(() => {
    const here = now();
    // The screen may have moved on before this address was drawn.
    if (screen === shown.current || !here || screenOf(here) !== screen) return;
    shown.current = screen;
    setShowing({ key: generateId(), view: viewOf(at) });
  }, [screen]);
  useEffect(forget, [screen]);
  const placed = ({ tab, how, ...view }: Record<string, unknown>) => {
    const here = now();
    const place = tab || FIRST;
    if (!here || typeof place !== "string" || !placesOf("invoices").includes(place)) return;
    const next: AppAddress = { ...here, place, view: viewIn(view) };
    shown.current = screenOf(next);
    if (shown.current === screenOf(here)) return;
    if (how === "pushState") history.pushState(null, "", addressIn(next));
    else writeAddress(addressIn(next));
  };

  const [version, setVersion] = useState(0);
  const before = useRef(talks.data);
  useEffect(() => {
    if (talks.data && before.current && mayHaveChanged(before.current, talks.data)) setVersion((n) => n + 1);
    before.current = talks.data ?? before.current;
  }, [talks.data]);

  const show = (view: InvoicesView) => {
    const here = now() ?? at;
    const next: AppAddress = { ...here, ...placeFor(view), talk: narrow ? null : here.talk };
    if (screenOf(next) === screenOf(here) || mayDropFrame(say)) goInPage(addressIn(next));
  };
  const closed = useRef(false);
  // The field of the next conversation is another one.
  useEffect(() => { if (closed.current && !at.talk) document.getElementById(FIELD)?.focus(); closed.current = false; }, [at.talk]);
  const close = () => {
    if (!mayDropTalk(say)) return;
    goInPage(addressIn({ ...(now() ?? at), talk: null }));
    closed.current = true;
  };
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!at.talk) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing && !document.documentElement.dataset.window && !document.querySelector("details[open]")) latest.current(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [at.talk]);

  const asker = useRef<(text: string) => Promise<boolean>>(async () => false);
  const head = <div className="bar"><h2>{title ?? say("Nowa rozmowa", "New conversation")}</h2><button type="button" className="shut" aria-label={say("Zamknij rozmowę", "Close the conversation")} title={say("Zamknij rozmowę", "Close the conversation")} onClick={close}><Icon name="close" /></button></div>;
  return (
    <main className={`app-page ${at.talk ? "talking" : ""}`}>
      <AppPlaces at={at} row />
      <div className="app-screen">
        <div className="said" role="status">{said}</div>
        <InvoicesFrame inApp agent={invoicesAgent} showing={showing} version={String(version)} busy={!!talks.data?.some((one) => one.active)} onKeep={keep} onAsk={(text) => asker.current(text)} onPlace={placed} onEscape={() => {}} onChanged={() => waiting.ask()} />
      </div>
      {open && <Chat key={open.id} id={open.id} exists={open.exists} head={head} parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} onChanged={changed} app={{ id: "invoices", onShow: show, asker }} />}
    </main>
  );
}
