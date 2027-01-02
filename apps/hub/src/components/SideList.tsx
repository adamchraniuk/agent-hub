"use client";

import { useSay } from "language/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "ui/react";
import { type AppAddress, addressIn, APP_IDS, APPS, atPlace } from "@/lib/apps";
import { dated, timeOf } from "./api";
import { FIELD, LIST_COOKIE, SHELL } from "./places";
import { AppPlaces, Count, useAppCount } from "./AppPlaces";
import { TalkLink } from "./TalkLink";
import { type Age, byAge, matching, repeated, useRemoveTalk } from "./talks";
import { useThings } from "./Things";
import { useWho } from "./Who";

/** From this width of the hub the whole list stands beside the page. The same as in side.css. */
const ROOM = 900;
/** Fewer conversations are seen at once. */
const MANY = 10;
const YEAR_S = 365 * 24 * 60 * 60;

interface Props {
  path: string;
  /** The app on the page. The column then has its places and its conversations. */
  app: AppAddress | null;
  talk: string | null;
  /** What the person chose before. The server knows it, so the first drawing has the right width. */
  folded: boolean;
  /** The list lies over the page. */
  over: boolean;
  onOver: (over: boolean) => void;
  /** The button at the top, where the column does not fit. */
  opener: RefObject<HTMLButtonElement | null>;
  account: ReactNode;
}

/** The column on the left: a new conversation, the desk, the artifacts, the conversations and the account. */
export function SideList({ path, app, talk, folded, over, onOver, opener, account }: Props) {
  const say = useSay();
  const { talks, waiting: { count: waiting } } = useThings();
  const { may } = useWho();
  const countIn = useAppCount();
  const { remove, problem } = useRemoveTalk();
  const [isFolded, setFolded] = useState(folded);
  const [hasRoom, setRoom] = useState(true);
  const [typed, setTyped] = useState("");
  const side = useRef<HTMLElement>(null);
  const turner = useRef<HTMLButtonElement>(null);
  /** The person asked for a new conversation, so the field gets the focus. */
  const begins = useRef(false);

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setRoom(entry!.contentRect.width >= ROOM));
    watch.observe(document.getElementById(SHELL)!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (hasRoom) onOver(false); }, [hasRoom]);
  useEffect(() => {
    if (!over) return;
    const page = [...document.querySelectorAll<HTMLElement>(`#${SHELL} > :is(.top, .page)`)];
    for (const one of page) one.inert = true;
    turner.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || side.current?.querySelector("details[open]")) return;
      event.preventDefault();
      onOver(false);
    };
    // Before the window of an artifact, which closes with Escape too.
    addEventListener("keydown", escape, true);
    return () => {
      for (const one of page) one.inert = false;
      removeEventListener("keydown", escape, true);
      if (!side.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      (opener.current?.checkVisibility() ? opener.current : turner.current)?.focus();
    };
  }, [over]);
  useEffect(() => {
    if (!begins.current || path !== "/" || talk) return;
    begins.current = false;
    requestAnimationFrame(() => document.getElementById(FIELD)?.focus());
  }, [path, talk]);

  const hasTalks = !!talks.data;
  useEffect(() => { if (talk) side.current?.querySelector(`[data-talk="${CSS.escape(talk)}"]`)?.scrollIntoView({ block: "nearest" }); }, [talk, hasTalks]);

  const turn = () => {
    if (over || !hasRoom) return onOver(!over);
    setFolded(!isFolded);
    document.cookie = `${LIST_COOKIE}=${isFolded ? "open" : "folded"}; path=/; max-age=${YEAR_S}; samesite=lax`;
  };
  const isWhole = over || (hasRoom && !isFolded);
  const turned = isWhole ? say("Zwiń listę", "Fold the list") : say("Rozwiń listę", "Unfold the list");
  const all = talks.data ?? [];
  const hasFilter = all.length > MANY;
  const found = hasFilter ? matching(all, typed) : all;
  const again = repeated(found);
  const names: Record<Age, string> = { today: say("Dzisiaj", "Today"), yesterday: say("Wczoraj", "Yesterday"), week: say("Ostatnie 7 dni", "Last 7 days"), older: say("Starsze", "Older") };
  const isBusy = all.some((one) => one.active);
  const drop = async (id: string) => {
    const at = found.findIndex((one) => one.id === id);
    const next = found[at + 1] ?? found[at - 1];
    if (!(await remove(id))) return;
    (side.current?.querySelector<HTMLElement>(next ? `[data-talk="${CSS.escape(next.id)}"]` : ".every"))?.focus();
  };
  const begin = () => {
    begins.current = true;
    if (path === "/" && !talk) { begins.current = false; document.getElementById(FIELD)?.focus(); }
  };
  const own = app && APPS[app.app];
  const apps = APP_IDS.filter((id) => may(APPS[id].role));
  const talkAt = (id: string) => (app ? addressIn({ ...app, talk: id }) : `/?c=${encodeURIComponent(id)}`);
  const isOpen = (id: string) => (path === "/" || !!app) && talk === id;
  const place = (href: string, name: string, icon: IconName, now: boolean, more?: ReactNode, className?: string) => <TalkLink className={className} href={href} title={name} aria-current={now ? "page" : undefined}><Icon name={icon} /><span>{name}</span>{more}</TalkLink>;

  return (
    <aside ref={side} className={`side ${isFolded ? "folded" : ""} ${over ? "over" : ""}`} aria-label={say("Menu", "Menu")} onClick={(event) => { if (over && (event.target as Element).closest("a")) onOver(false); }}>
      <div className="column"><div>
        <div className="head">{app ? place("/", say("Cały Agent Hub", "The whole Agent Hub"), "back", false, undefined, "out") : <b>Agent Hub</b>}<button ref={turner} type="button" aria-expanded={isWhole} aria-label={turned} title={turned} onClick={turn}><Icon name={over ? "close" : "side"} /></button></div>
        {own ? (
          <>
            <p className="app-name">{say(own.name.pl, own.name.en)}</p>
            <TalkLink className="fresh" href={atPlace(app!, own.add.id)} title={say(own.add.name.pl, own.add.name.en)} aria-current={app!.place === own.add.id ? "page" : undefined}><Icon name="plus" /><span>{say(own.add.name.pl, own.add.name.en)}</span></TalkLink>
            <AppPlaces at={app!} />
          </>
        ) : (
          <>
            <TalkLink className="fresh" href="/" title={say("Nowa rozmowa", "New conversation")} onClick={begin}><Icon name="plus" /><span>{say("Nowa rozmowa", "New conversation")}</span></TalkLink>
            <nav aria-label={say("Główna", "Main")}>
              {place("/", say("Biurko", "Desk"), "desk", path === "/" && !talk, <Count of={waiting} />)}
              {place("/artifacts", say("Artefakty", "Artifacts"), "artifacts", path === "/artifacts")}
              {place("/conversations", say("Rozmowy", "Conversations"), "chat", path === "/conversations", isBusy && <i className="busy" />, "when-folded")}
            </nav>
            {apps.length > 0 && <nav className="apps" aria-labelledby="apps"><h2 id="apps">{say("Aplikacje", "Apps")}</h2>{apps.map((id) => <div key={id}>{place(`/apps/${id}`, say(APPS[id].name.pl, APPS[id].name.en), APPS[id].icon, false, <Count of={countIn(id)} />)}</div>)}</nav>}
          </>
        )}
        <section className="talk-list" aria-label={own ? say(own.talks.pl, own.talks.en) : say("Twoje rozmowy", "Your conversations")}>
          {hasFilter && <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label={say("Szukaj rozmowy", "Find a conversation")} placeholder={say("Szukaj rozmowy", "Find a conversation")} />}
          {(problem || talks.error) && <p role="alert">{problem || talks.error}</p>}
          <div>
            {talks.data && !all.length && <p>{say("Tu pojawią się Twoje rozmowy.", "Your conversations will be here.")}</p>}
            {all.length > 0 && !found.length && <p role="status">{say("Żadna rozmowa nie pasuje.", "No conversation fits.")}</p>}
            {byAge(found).map((group) => (
              <section key={group.age}><h2>{names[group.age]}</h2>
                <ul aria-label={names[group.age]}>{group.talks.map(({ id, title, active, updatedAt }) => {
                  const at = again.has(title) ? (group.age === "today" || group.age === "yesterday" ? timeOf(updatedAt) : dated(updatedAt)) : "";
                  return <li key={id} className={isOpen(id) ? "here" : undefined}>
                    <TalkLink data-talk={id} href={talkAt(id)} title={title} aria-current={isOpen(id) ? "page" : undefined}><span>{title}</span>{(active || at) && <small>{active && <><i className="busy" />{say("agent pracuje", "an agent is working")}</>}{active && at && " · "}{at}</small>}</TalkLink>
                    <button type="button" aria-label={[say(`Usuń z listy: ${title}`, `Delete from the list: ${title}`), at].filter(Boolean).join(", ")} title={say("Usuń", "Delete")} onClick={() => void drop(id)}><Icon name="close" /></button>
                  </li>;
                })}</ul>
              </section>
            ))}
          </div>
          <TalkLink className="every" href="/conversations" aria-current={path === "/conversations" ? "page" : undefined}>{say("Wszystkie rozmowy", "All conversations")}</TalkLink>
        </section>
        {account}
      </div></div>
      {over && <div className="beside" aria-hidden="true" onClick={() => onOver(false)} />}
    </aside>
  );
}
