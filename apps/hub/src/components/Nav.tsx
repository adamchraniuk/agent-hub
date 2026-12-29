"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWho } from "./Who";

const GROUPS = [
  ["Praca", [["/", "Czat", "guest"], ["/runs", "Przebiegi", "admin"]]],
  ["Zespół", [["/agents", "Agenci", "admin"], ["/skills", "Skille", "user"], ["/graphs", "Grafy", "admin"]]],
  ["Jakość", [["/evals", "Oceny", "admin"]]],
] as const;

/** `login` is the address of the login service, `home` the hub's own: a person comes back to the page they left. */
export function Nav({ login, home }: { login: string; home: string }) {
  const path = usePathname();
  const { who, may } = useWho();
  const groups = GROUPS.map(([group, pages]) => [group, pages.filter(([, , role]) => may(role))] as const).filter(([, pages]) => pages.length);
  const account = `${login}/login?to=${encodeURIComponent(home + path)}`;
  return (
    <header className="sidebar">
      <span className="brand"><span className="brand-mark" aria-hidden="true">A</span>Agent Hub</span>
      <nav aria-label="Główna">
        {groups.map(([group, pages]) => (
          <div key={group} role="group" aria-label={group}>
            <small aria-hidden="true">{group}</small>
            {pages.map(([href, name]) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{name}</Link>)}
          </div>
        ))}
      </nav>
      <p className="account">{who && who.role !== "guest" ? <><span className="quiet">{who.name}</span><a href={account}>Konto i wylogowanie</a></> : <><span className="quiet">Rozmawiasz jako gość.</span><a href={account}>Zaloguj</a></>}</p>
    </header>
  );
}
