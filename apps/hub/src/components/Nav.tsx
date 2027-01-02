"use client";

import type { Say } from "language";
import { LanguageSwitch, useSay } from "language/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Mode } from "ui";
import { Icon, type IconName, Menu, ModeSwitch } from "ui/react";
import type { Role } from "auth-client";
import { addressIn, appAt, APPS } from "@/lib/apps";
import { guardLinks, mayDropTalk, mayLeave } from "./leaving";
import { SideList } from "./SideList";
import { goInPage, TalkLink } from "./TalkLink";
import { same, split, type Tab, useTabs } from "./tabs";
import { useThings } from "./Things";
import { useWho } from "./Who";

type Page = [href: string, name: string, role: Role, icon: IconName];
const others = (say: Say): Page[] => [["/runs", say("Przebiegi", "Runs"), "admin", "list"], ["/monitoring", "Monitoring", "admin", "chart"], ["/log", say("Dziennik", "Log"), "admin", "list"], ["/agents", say("Agenci", "Agents"), "admin", "agents"], ["/skills", say("Skille", "Skills"), "user", "skill"], ["/graphs", say("Grafy", "Graphs"), "admin", "graph"], ["/evals", say("Oceny", "Evaluations"), "admin", "check"]];

/** The same as in chat.css. */
const TAB = 150;
const REST = 88;
const NOBODY: string[] = [];

const outside = ({ kind, id }: Pick<Tab, "kind" | "id">) => (kind === "chat" ? `/?c=${encodeURIComponent(id)}` : kind === "trail" ? `/trails/${id.split("/").map(encodeURIComponent).join("/")}` : `/artifacts/${encodeURIComponent(id)}`);
const openAt = (path: string, talk: string | null): Pick<Tab, "kind" | "id"> | null => {
  if (path === "/" || appAt(path, new URLSearchParams())) return talk ? { kind: "chat", id: talk } : null;
  const trail = path.match(/^\/trails\/((?:order|invoice)\/[^/]+)$/)?.[1];
  if (trail) return { kind: "trail", id: decodeURIComponent(trail) };
  const id = path.match(/^\/artifacts\/([^/]+)$/)?.[1];
  return id ? { kind: "artifact", id: decodeURIComponent(id) } : null;
};

/** The address changes before the page is drawn again, so a quick second click has to ask it and not the last drawing. */
const openNow = () => openAt(location.pathname, new URLSearchParams(location.search).get("c"));

/** `login` is the address of the login service, `home` the hub's own: a person comes back to the page they left. */
export function Nav({ login, home, mode, folded }: { login: string; home: string; mode?: Mode; folded: boolean }) {
  const path = usePathname();
  const query = useSearchParams();
  const app = appAt(path, query);
  const talk = query.get("c");
  const router = useRouter();
  const say = useSay();
  const { who, may } = useWho();
  const { talks, artifacts, trails } = useThings();
  const { tabs, visit, close } = useTabs(who?.id ?? "", who?.guests ?? NOBODY);
  const place = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  const [width, setWidth] = useState(0);
  const current = openAt(path, talk);
  const trailName = (id: string) => (id.startsWith("order/") ? say(`Nić ${id.slice("order/".length)}`, `Trail ${id.slice("order/".length)}`) : trails[id] ? say(`Nić ${trails[id]}`, `Trail ${trails[id]}`) : say("Nić faktury", "Trail of an invoice"));
  const nameOf = ({ kind, id }: Pick<Tab, "kind" | "id">) => (kind === "chat" ? talks.data?.find((one) => one.id === id)?.title : kind === "trail" ? trailName(id) : artifacts.data?.find((one) => one.id === id)?.name);
  const here = path + (talk ?? "");
  const known = !!current && (current.kind === "trail" ? current.id in trails : nameOf(current) !== undefined);

  useEffect(() => guardLinks(say), [say]);
  useEffect(() => {
    if (!current || !same(openNow(), current)) return;
    if (known) visit(current);
    else if (current.kind !== "trail") (current.kind === "chat" ? talks : artifacts).reload();
  }, [here, known, visit]);
  const named = tabs.filter((tab) => nameOf(tab) !== undefined && (!app || tab.kind === "chat"));
  const addressOf = (tab: Pick<Tab, "kind" | "id">) => (app && tab.kind === "chat" ? addressIn({ ...app, talk: tab.id }) : outside(tab));
  const some = named.length > 0;
  useLayoutEffect(() => {
    if (!some) return;
    const watch = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, [some]);

  const room = named.length * TAB <= width ? named.length : Math.max(0, Math.floor((width - REST) / TAB));
  const { shown, rest } = split(named, room);

  const shut = (tab: Tab) => {
    const own = same(openNow(), tab);
    if (own && !(app ? mayDropTalk : mayLeave)(say)) return;
    const at = named.indexOf(tab);
    const next = named[at + 1] ?? named[at - 1];
    close(tab);
    const to = next ? addressOf(next) : app ? addressIn({ ...app, talk: null }) : "/";
    if (own && !goInPage(to)) router.push(to);
    requestAnimationFrame(() => {
      // The closed button took the focus with it, unless the person has already put it somewhere else.
      if (document.activeElement !== document.body) return;
      const places = [place.current?.querySelector("details[open] > div"), place.current, document.querySelector(".side nav"), opener.current].find((one) => one?.checkVisibility());
      (places?.querySelector<HTMLElement>("a[aria-current]") ?? places?.querySelector<HTMLElement>("summary, a") ?? opener.current)?.focus();
    });
  };
  const row = (tab: Tab) => (
    <li key={tab.kind + tab.id} className={same(current, tab) ? "here" : undefined}>
      <TalkLink href={addressOf(tab)} title={nameOf(tab)} aria-current={same(current, tab) ? "page" : undefined}><Icon name={tab.kind === "artifact" ? "artifacts" : tab.kind} /><span>{nameOf(tab)}</span></TalkLink>
      <button type="button" aria-label={say(`Zamknij kartę: ${nameOf(tab)}`, `Close the tab: ${nameOf(tab)}`)} onClick={() => shut(tab)}><Icon name="close" /></button>
    </li>
  );
  const signedIn = !!who && who.role !== "guest";
  const more = others(say).filter(([, , role]) => may(role));
  const account = (
    <Menu key={`account ${here}`} className="account lft upw" label={<><Icon name="account" /><span>{say("Konto", "Account")}</span>{signedIn && <small>{who.name}</small>}</>}>
      {!signedIn && <p>{say("Rozmawiasz jako gość.", "You are chatting as a guest.")}</p>}
      <a href={`${login}/login?to=${encodeURIComponent(home + path)}`}>{signedIn ? say("Konto i wylogowanie", "Account and sign out") : say("Zaloguj", "Sign in")}</a>
      {more.length > 0 && <nav aria-label={say("Pozostałe strony", "Other pages")}>{more.map(([href, name, , icon]) => <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}><Icon name={icon} />{name}</Link>)}</nav>}
      <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" chosen={mode} /></div>
      <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
    </Menu>
  );
  return (
    <>
      <SideList path={path} app={app} talk={talk} folded={folded} over={over} onOver={setOver} opener={opener} account={account} />
      <header className={`top ${app && !some ? "bare" : ""}`}>
        <div>
          <button ref={opener} type="button" className="drawer" aria-expanded={over} aria-label={say("Menu i rozmowy", "Menu and conversations")} onClick={() => setOver(true)}><Icon name="list" /></button>
          {app && <b className="app-name">{say(APPS[app.app].name.pl, APPS[app.app].name.en)}</b>}
          <nav ref={place} className="open" aria-label={say("Otwarte", "Open")} hidden={!some}>
            {shown.length > 0 && <ul>{shown.map(row)}</ul>}
            {width > 0 && rest.length > 0 && (
              <Menu key={here} stays className={`others ${rest.some((tab) => same(current, tab)) ? "here" : ""}`} label={shown.length ? <><span aria-hidden="true">+{rest.length}</span><span className="vh">{say(`Pozostałe otwarte: ${rest.length}`, `Other open: ${rest.length}`)}</span></> : say(`Otwarte: ${rest.length}`, `Open: ${rest.length}`)}>
                <ul>{rest.map(row)}</ul>
              </Menu>
            )}
          </nav>
        </div>
      </header>
    </>
  );
}
