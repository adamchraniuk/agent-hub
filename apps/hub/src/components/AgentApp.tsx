"use client";

import { generateId } from "ai";
import { useSay } from "language/react";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "ui/react";
import { type AppAddress, addressIn, appAt, type AppId, APPS, type AppView, placesOf, viewIn } from "@/lib/apps";
import type { ArtifactSaved } from "@/lib/contract";
import { Chat } from "./Chat";
import type { MadeInWindow } from "./InvoicesFrame";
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

const screenOf = (at: AppAddress) => addressIn({ ...at, talk: null });
const now = () => appAt(location.pathname, new URLSearchParams(location.search));
const firstOf = (app: AppId) => APPS[app].places[0].id;
const viewOf = ({ app, place, view }: AppAddress) => ({ ...view, ...(place !== firstOf(app) && { tab: place }) });

/** What the page gives to the screen of an agent. */
export interface AppScreen {
  showing: { key: string; view: AppView & { tab?: string } };
  /** Changes after each answer of the agent. */
  version: string;
  /** The agent works in one of the conversations with it, which need not be open. */
  busy: boolean;
  onKeep: (made: MadeInWindow) => Promise<ArtifactSaved | null>;
  onAsk: (text: string) => Promise<boolean>;
  onPlace: (said: Record<string, unknown>) => void;
  onChanged: () => void;
  /** The screen has opened a project, and names it. */
  onOpened: (open: { id: string; title: string }) => void;
}
interface Props {
  app: AppId;
  parcelAgent: string;
  invoicesAgent: string;
  screen: (given: AppScreen) => ReactNode;
}

/** An agent as an app of the hub: its own screen on the whole page, and a conversation with it beside. Only the hub writes the history, so the address always says what the screen shows. */
export function AgentApp({ app, parcelAgent, invoicesAgent, screen: screenWith }: Props) {
  const say = useSay();
  const asked = appAt(usePathname(), useSearchParams());
  /** The address already names the next page while this one still stands. */
  const last = useRef(asked!);
  if (asked) last.current = asked;
  const at = last.current;
  const screen = screenOf(at);
  const narrow = useNarrow();
  const { talks, waiting } = useThings();
  const { keep, said, forget } = useKeep(APPS[app].agent);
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
    const place = tab || firstOf(app);
    if (!here || typeof place !== "string" || !placesOf(app).includes(place)) return;
    const next: AppAddress = { ...here, place, view: viewIn(app, view) };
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

  const show = (to: Pick<AppAddress, "place" | "view">) => {
    const here = now() ?? at;
    const next: AppAddress = { ...here, ...to, talk: narrow ? null : here.talk };
    if (screenOf(next) === screenOf(here) || mayDropFrame(say)) goInPage(addressIn(next));
  };
  const [opened, setOpened] = useState<{ id: string; title: string }>();
  const project = at.place === firstOf(app) ? at.view.parcel : undefined;
  const about = useMemo(() => (project ? { id: project, title: opened?.id === project ? opened.title : say(`Działka ${project}`, `Plot ${project}`), variant: Number(at.view.variant ?? 0) } : undefined), [project, opened, at.view.variant, say]);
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
        {screenWith({ showing, version: String(version), busy: !!talks.data?.some((one) => one.active), onKeep: keep, onAsk: (text) => asker.current(text), onPlace: placed, onChanged: () => waiting.ask(), onOpened: setOpened })}
      </div>
      {open && <Chat key={open.id} id={open.id} exists={open.exists} head={head} parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} onChanged={changed} app={{ id: app, onShow: show, asker, about }} />}
    </main>
  );
}
