"use client";

import Link from "next/link";
import { useApi, when } from "@/components/api";
import { OWNERS } from "@/components/SkillFields";
import { AGENT_NAMES, type SkillRow } from "@/lib/contract";

const owners = (skill: SkillRow) => (skill.agents.length === OWNERS.length ? "wszyscy" : skill.agents.map((a) => AGENT_NAMES[a]).join(", ") || "nikt");

export default function SkillsPage() {
  const { data, error } = useApi<SkillRow[]>("/api/skills");
  return (
    <main className="stack">
      <header className="split"><h1>Skille</h1><Link className="button primary" href="/skills/new">Nowy skill</Link></header>
      <p className="quiet">Instrukcje dla agentów. Twój skill działa w Twoich rozmowach. Dla wszystkich udostępnia go administrator.</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">Wczytuję skille…</p>}
      {data?.length === 0 && <p className="quiet">Nie ma jeszcze żadnego skilla.</p>}
      {!!data?.length && <section className="panel scroll" aria-label="Lista skilli"><table><thead><tr><th>Skill</th><th>Wersja</th><th>Kto korzysta</th><th>Czyje rozmowy</th><th>Stan</th><th>Zmieniony</th></tr></thead><tbody>{data.map((s) => (
        <tr key={s.id}><td className="request"><Link href={`/skills/${s.id}`}>{s.name}</Link><small>{s.description}</small></td><td>v{s.version}</td><td>{owners(s)}</td><td>{s.shared ? "wszystkich" : s.mine ? "Twoje" : "autora"}</td><td><span className={`flag ${s.enabled ? "good" : ""}`}>{s.enabled ? "włączony" : "wyłączony"}</span></td><td>{when(s.updatedAt)}</td></tr>
      ))}</tbody></table></section>}
    </main>
  );
}
