"use client";

import type { Say } from "language";
import { LanguageSwitch, useSay } from "language/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWho } from "./Who";

const groupsIn = (say: Say) => [
  [say("Praca", "Work"), [["/", say("Czat", "Chat"), "guest"], ["/artifacts", say("Artefakty", "Artifacts"), "guest"], ["/runs", say("Przebiegi", "Runs"), "admin"], ["/monitoring", "Monitoring", "admin"]]],
  [say("Zespół", "Team"), [["/agents", say("Agenci", "Agents"), "admin"], ["/skills", say("Skille", "Skills"), "user"], ["/graphs", say("Grafy", "Graphs"), "admin"]]],
  [say("Jakość", "Quality"), [["/evals", say("Oceny", "Evaluations"), "admin"]]],
] as const;

/** `login` is the address of the login service, `home` the hub's own: a person comes back to the page they left. */
export function Nav({ login, home }: { login: string; home: string }) {
  const path = usePathname();
  const say = useSay();
  const { who, may } = useWho();
  const groups = groupsIn(say).map(([group, pages]) => [group, pages.filter(([, , role]) => may(role))] as const).filter(([, pages]) => pages.length);
  const account = `${login}/login?to=${encodeURIComponent(home + path)}`;
  return (
    <header className="sidebar">
      <span className="brand"><span className="brand-mark" aria-hidden="true">A</span>Agent Hub</span>
      <nav aria-label={say("Główna", "Main")}>
        {groups.map(([group, pages]) => (
          <div key={group} role="group" aria-label={group}>
            <small aria-hidden="true">{group}</small>
            {pages.map(([href, name]) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{name}</Link>)}
          </div>
        ))}
      </nav>
      <div className="account"><LanguageSwitch className="seg" />{who && who.role !== "guest" ? <><span className="quiet">{who.name}</span><a href={account}>{say("Konto i wylogowanie", "Account and sign out")}</a></> : <><span className="quiet">{say("Rozmawiasz jako gość.", "You are chatting as a guest.")}</span><a href={account}>{say("Zaloguj", "Sign in")}</a></>}</div>
    </header>
  );
}
