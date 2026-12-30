"use client";

import type { Say } from "language";
import { LanguageSwitch, useSay } from "language/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Mode } from "ui";
import { Icon, type IconName, Menu, ModeSwitch } from "ui/react";
import type { Role } from "auth-client";
import { useWho } from "./Who";

type Page = [href: string, name: string, role: Role, icon: IconName];
const everyday = (say: Say): Page[] => [["/", say("Czat", "Chat"), "guest", "chat"], ["/artifacts", say("Artefakty", "Artifacts"), "guest", "artifacts"]];
const others = (say: Say): Page[] => [["/runs", say("Przebiegi", "Runs"), "admin", "list"], ["/monitoring", "Monitoring", "admin", "chart"], ["/agents", say("Agenci", "Agents"), "admin", "agents"], ["/skills", say("Skille", "Skills"), "user", "skill"], ["/graphs", say("Grafy", "Graphs"), "admin", "graph"], ["/evals", say("Oceny", "Evaluations"), "admin", "check"]];

/** `login` is the address of the login service, `home` the hub's own: a person comes back to the page they left. */
export function Nav({ login, home, mode }: { login: string; home: string; mode?: Mode }) {
  const path = usePathname();
  const say = useSay();
  const { who, may } = useWho();
  const account = `${login}/login?to=${encodeURIComponent(home + path)}`;
  const links = (pages: Page[], className?: string) => pages.filter(([, , role]) => may(role)).map(([href, name, , icon]) => <Link key={href} href={href} className={className} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}><Icon name={icon} />{name}</Link>);
  const more = links(others(say));
  return (
    <header className="rail">
      <span className="brand" aria-hidden="true">A</span>
      <nav aria-label={say("Główna", "Main")}>{links(everyday(say))}{links(others(say), "wide-only")}</nav>
      <Menu key={path} className="lft upw" label={<><span className="wide-only"><Icon name="account" />{say("Konto", "Account")}</span><span className="narrow-only"><Icon name="more" />{say("Więcej", "More")}</span></>}>
        {more.length > 0 && <nav className="narrow-only" aria-label={say("Pozostałe strony", "Other pages")}>{more}</nav>}
        <p>{who && who.role !== "guest" ? who.name : say("Rozmawiasz jako gość.", "You are chatting as a guest.")}</p>
        <a href={account}>{who && who.role !== "guest" ? say("Konto i wylogowanie", "Account and sign out") : say("Zaloguj", "Sign in")}</a>
        <div><small>{say("Wygląd", "Look")}</small><ModeSwitch className="seg" chosen={mode} /></div>
        <div><small>{say("Język", "Language")}</small><LanguageSwitch className="seg" /></div>
      </Menu>
    </header>
  );
}
