"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS = [
  ["Praca", [["/", "Czat"], ["/runs", "Przebiegi"]]],
  ["Zespół", [["/agents", "Agenci"], ["/skills", "Skille"], ["/graphs", "Grafy"]]],
  ["Jakość", [["/evals", "Oceny"]]],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <header className="sidebar">
      <span className="brand"><span className="brand-mark" aria-hidden="true">A</span>Agent Hub</span>
      <nav aria-label="Główna">
        {GROUPS.map(([group, pages]) => (
          <div key={group} role="group" aria-label={group}>
            <small aria-hidden="true">{group}</small>
            {pages.map(([href, name]) => <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>{name}</Link>)}
          </div>
        ))}
      </nav>
    </header>
  );
}
