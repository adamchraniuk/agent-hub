"use client";

import "../admin.css";
import type { Say } from "language";
import { useSay } from "language/react";
import Link from "next/link";
import { useApi, when } from "@/components/api";
import { Records } from "@/components/Records";
import { OWNERS } from "@/components/SkillFields";
import { agentNames, type SkillRow } from "@/lib/contract";

const owners = (skill: SkillRow, say: Say) => (skill.agents.length === OWNERS.length ? say("wszyscy", "all") : skill.agents.map((a) => agentNames(say)[a]).join(", ") || say("nikt", "nobody"));

export default function SkillsPage() {
  const say = useSay();
  const { data, error } = useApi<SkillRow[]>("/api/skills");
  const skills = data?.toSorted((a, b) => Number(b.enabled) - Number(a.enabled));
  return (
    <main className="stack report">
      <header><h1>{say("Skille", "Skills")}</h1><Link className="button main" href="/skills/new">{say("Nowy skill", "New skill")}</Link></header>
      <p>{say("Instrukcje, których trzymają się agenci. Twój skill działa w Twoich rozmowach. Dla wszystkich udostępnia go administrator.", "Instructions that the agents keep to. Your skill works in your conversations. An admin can share it with everyone.")}</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję skille…", "Loading the skills…")}</p>}
      {data?.length === 0 && <p>{say("Nie ma jeszcze żadnego skilla.", "There are no skills yet.")}</p>}
      {!!skills?.length && <Records label={say("Lista skilli", "List of skills")} rows={skills} keyOf={(s) => s.id} columns={[
        { name: "Skill", cell: (s) => <><Link href={`/skills/${s.id}`}>{s.name}</Link><small>{say("Kiedy:", "When:")} {s.description}</small></> },
        { name: say("Kto korzysta", "Used by"), narrow: "brief", cell: (s) => owners(s, say) },
        { name: say("Czyje rozmowy", "Conversations of"), narrow: "more", cell: (s) => (s.shared ? say("wszystkich", "everyone") : s.mine ? say("Twoje", "you") : say("autora", "its author")) },
        { name: say("Stan", "State"), cell: (s) => <span className={`state ${s.enabled ? "good" : ""}`}>{s.enabled ? say("włączony", "on") : say("wyłączony", "off")}</span> },
        { name: say("Wersja", "Version"), narrow: "more", cell: (s) => `v${s.version}` },
        { name: say("Zmieniony", "Changed"), narrow: "more", cell: (s) => when(s.updatedAt) },
      ]} />}
    </main>
  );
}
