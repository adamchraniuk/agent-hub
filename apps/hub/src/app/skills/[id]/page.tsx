"use client";

import Link from "next/link";
import { use, useState } from "react";
import { api, messageOf, useApi, when } from "@/components/api";
import { useWho } from "@/components/Who";
import { SettingsFields, SkillForm, type SkillSettings, type SkillWords } from "@/components/SkillFields";
import type { SkillVersion, SkillView } from "@/lib/contract";

const uses = ({ used, bad }: SkillVersion) => (used ? `odpowiedzi: ${used}${bad ? `, w tym złych: ${bad}` : ""}` : "jeszcze nieużyta");

export default function SkillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const url = `/api/skills/${encodeURIComponent(id)}`;
  const { data: skill, error, reload, set } = useApi<SkillView>(url);
  const { may } = useWho();
  /** A shared skill speaks to everyone's agents, so only an admin changes it. */
  const fixed = !!skill?.shared && !may("admin");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const publish = async (text: SkillWords) => { await api(url, { method: "POST", body: { base: skill!.version, text } }); reload(); };
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    await work().catch((e) => { setProblem(messageOf(e)); reload(); });
    setBusy(false);
  };
  const settings = (next: SkillSettings) => act(() => { set({ ...skill!, ...next }); return api(url, { method: "PATCH", body: next }); });
  return (
    <main className="stack">
      <p><Link href="/skills">← Skille</Link></p>
      {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
      {skill && (
        <>
          <h1 className="heading">{skill.name}<span className="flag">v{skill.version}</span>{skill.shared && <span className="flag">dla wszystkich</span>}<span className={`flag ${skill.enabled ? "good" : ""}`}>{skill.enabled ? "włączony" : "wyłączony"}</span></h1>
          {fixed && <p className="note">Administrator udostępnił ten skill wszystkim, więc tylko on może go zmieniać.</p>}
          <div className="skill">
            {fixed ? <section className="panel"><h2>Treść</h2><p className="quiet">{skill.description}</p><pre>{skill.content}</pre></section> : <SkillForm key={skill.version} noted start={skill} action={`Zapisz jako v${skill.version + 1}`} onSave={publish} />}
            <div className="stack-inner">
              <section className="panel" aria-label="Ustawienia"><h2>Ustawienia</h2><p className="quiet">Działają od razu i nie tworzą wersji.</p>
                <SettingsFields value={{ enabled: skill.enabled, shared: skill.shared, agents: skill.agents }} disabled={busy || fixed} onChange={(next) => void settings(next)} /></section>
              <section className="panel" aria-label="Historia wersji"><h2>Historia wersji</h2>
                <ol className="timeline versions">{skill.versions.map((v) => (
                  <li key={v.version} className={v.version === skill.version ? "" : "past"}>
                    <div><strong>v{v.version}{v.version === skill.version && " · obecna"}</strong><small>{when(v.createdAt)}</small></div>
                    {v.note && <p>{v.note}</p>}
                    <small>{uses(v)}</small>
                    <details><summary>Pokaż treść</summary><p className="quiet">{v.name}. {v.description}</p><pre>{v.content}</pre></details>
                    {!fixed && v.version !== skill.version && <button type="button" disabled={busy} onClick={() => void act(() => publish({ name: v.name, description: v.description, content: v.content, note: `Przywrócona treść v${v.version}` }))}>Przywróć</button>}
                  </li>
                ))}</ol></section>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
