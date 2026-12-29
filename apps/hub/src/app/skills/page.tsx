"use client";

import type { Say } from "language";
import { useSay } from "language/react";
import Link from "next/link";
import { useApi, when } from "@/components/api";
import { OWNERS } from "@/components/SkillFields";
import { agentNames, type SkillRow } from "@/lib/contract";

const owners = (skill: SkillRow, say: Say) => (skill.agents.length === OWNERS.length ? say("wszyscy", "all") : skill.agents.map((a) => agentNames(say)[a]).join(", ") || say("nikt", "nobody"));

export default function SkillsPage() {
  const say = useSay();
  const { data, error } = useApi<SkillRow[]>("/api/skills");
  return (
    <main className="stack">
      <header className="split"><h1>{say("Skille", "Skills")}</h1><Link className="button primary" href="/skills/new">{say("Nowy skill", "New skill")}</Link></header>
      <p className="quiet">{say("Instrukcje dla agentów. Twój skill działa w Twoich rozmowach. Dla wszystkich udostępnia go administrator.", "Instructions for the agents. Your skill works in your conversations. An admin can share it with everyone.")}</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję skille…", "Loading the skills…")}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nie ma jeszcze żadnego skilla.", "There are no skills yet.")}</p>}
      {!!data?.length && <section className="panel scroll" aria-label={say("Lista skilli", "List of skills")}><table><thead><tr><th>Skill</th><th>{say("Wersja", "Version")}</th><th>{say("Kto korzysta", "Used by")}</th><th>{say("Czyje rozmowy", "Conversations of")}</th><th>{say("Stan", "State")}</th><th>{say("Zmieniony", "Changed")}</th></tr></thead><tbody>{data.map((s) => (
        <tr key={s.id}><td className="request"><Link href={`/skills/${s.id}`}>{s.name}</Link><small>{s.description}</small></td><td>v{s.version}</td><td>{owners(s, say)}</td><td>{s.shared ? say("wszystkich", "everyone") : s.mine ? say("Twoje", "you") : say("autora", "its author")}</td><td><span className={`flag ${s.enabled ? "good" : ""}`}>{s.enabled ? say("włączony", "on") : say("wyłączony", "off")}</span></td><td>{when(s.updatedAt)}</td></tr>
      ))}</tbody></table></section>}
    </main>
  );
}
