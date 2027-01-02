"use client";

import "../../admin.css";
import type { Say } from "language";
import { useSay } from "language/react";
import Link from "next/link";
import { use, useState } from "react";
import { api, messageOf, useApi, when } from "@/components/api";
import { useWho } from "@/components/Who";
import { SettingsFields, SkillForm, type SkillSettings, type SkillWords, useRefusing } from "@/components/SkillFields";
import type { SkillVersion, SkillView } from "@/lib/contract";

const uses = ({ used, bad }: SkillVersion, say: Say) => (used ? `${say("odpowiedzi", "answers")}: ${used}${bad ? `, ${say("w tym złych", "bad ones")}: ${bad}` : ""}` : say("jeszcze nieużyta", "not used yet"));

export default function SkillPage({ params }: { params: Promise<{ id: string }> }) {
  const say = useSay();
  const { id } = use(params);
  const url = `/api/skills/${encodeURIComponent(id)}`;
  const { data: skill, error, reload, set } = useApi<SkillView>(url);
  const { may } = useWho();
  const refusing = useRefusing();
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
    <main className="stack report">
      <p><Link className="tap" href="/skills">{say("← Skille", "← Skills")}</Link></p>
      {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
      {skill && (
        <>
          <header><h1>{skill.name}: <span className={`state ${skill.enabled ? "good" : ""}`}>{skill.enabled ? say("włączony", "on") : say("wyłączony", "off")}</span></h1><p className="quiet">{say("Wersja", "Version")} v{skill.version}{skill.shared && say(" · dla wszystkich", " · for everyone")}</p></header>
          {fixed && <p className="note">{say("Administrator udostępnił ten skill wszystkim, więc tylko on może go zmieniać.", "An admin shared this skill with everyone, so only an admin can change it.")}</p>}
          <div className="skill">
            {fixed ? <section><h2>{say("Treść", "Content")}</h2><p className="quiet">{skill.description}</p><pre>{skill.content}</pre></section> : <SkillForm key={skill.version} noted start={skill} action={say(`Zapisz jako v${skill.version + 1}`, `Save as v${skill.version + 1}`)} onSave={publish} />}
            <div className="stack-inner">
              <section aria-label={say("Ustawienia", "Settings")}><h2>{say("Ustawienia", "Settings")}</h2><p className="quiet">{say("Działają od razu i nie tworzą wersji.", "They work at once and make no version.")}</p>
                <SettingsFields refusing={refusing} value={{ enabled: skill.enabled, shared: skill.shared, agents: skill.agents }} disabled={busy || fixed} onChange={(next) => void settings(next)} /></section>
              <section aria-label={say("Historia wersji", "History of versions")}><h2>{say("Historia wersji", "History of versions")}</h2>
                <ol className="timeline versions">{skill.versions.map((v) => (
                  <li key={v.version} className={v.version === skill.version ? "" : "past"}>
                    <div><strong>v{v.version}{v.version === skill.version && say(" · obecna", " · current")}</strong><small>{when(v.createdAt)}</small></div>
                    {v.note && <p>{v.note}</p>}
                    <small>{uses(v, say)}</small>
                    <details><summary>{say("Pokaż treść", "Show the content")}</summary><p className="quiet">{v.name}. {v.description}</p><pre>{v.content}</pre></details>
                    {!fixed && v.version !== skill.version && <button type="button" disabled={busy} onClick={() => void act(() => publish({ name: v.name, description: v.description, content: v.content, note: say(`Przywrócona treść v${v.version}`, `Restored content of v${v.version}`) }))}>{say("Przywróć", "Restore")}</button>}
                  </li>
                ))}</ol></section>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
