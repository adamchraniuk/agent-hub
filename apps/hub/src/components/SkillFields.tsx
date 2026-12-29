"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { AGENT_IDS, AGENT_NAMES, type AgentStatus, type SkillOwner } from "@/lib/contract";
import { messageOf, useApi } from "./api";
import { useWho } from "./Who";

export const OWNERS: SkillOwner[] = ["hub", ...AGENT_IDS];
export interface SkillSettings { enabled: boolean; shared: boolean; agents: SkillOwner[] }
export interface SkillWords { name: string; description: string; content: string; note: string }

export function SettingsFields({ value, onChange, disabled }: { value: SkillSettings; onChange: (next: SkillSettings) => void; disabled?: boolean }) {
  const { data } = useApi<{ agents: (AgentStatus & { id: string })[] }>("/api/agents");
  const { may } = useWho();
  const refuses = (id: SkillOwner) => data?.agents.some((a) => a.id === id && a.up && !a.skills);
  return (
    <fieldset className="choices" disabled={disabled}>
      <legend>Kto z niego korzysta</legend>
      {OWNERS.map((id) => (
        <label key={id}><input type="checkbox" checked={value.agents.includes(id)} onChange={(e) => onChange({ ...value, agents: e.target.checked ? [...value.agents, id] : value.agents.filter((a) => a !== id) })} />{AGENT_NAMES[id]}{refuses(id) && <span className="flag warn">nie przyjmuje skilli</span>}</label>
      ))}
      {may("admin") && <label className="switch"><input type="checkbox" checked={value.shared} onChange={(e) => onChange({ ...value, shared: e.target.checked })} />Dla wszystkich<span className="quiet">Działa w rozmowach każdej osoby, także gości.</span></label>}
      <label className="switch"><input type="checkbox" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} />Włączony</label>
    </fieldset>
  );
}

/** The words of a skill. Saving them always makes a version, so the button works only when something has changed. */
export function SkillForm({ start, action, noted, children, onSave }: { start: Omit<SkillWords, "note">; action: string; noted?: boolean; children?: ReactNode; onSave: (words: SkillWords) => Promise<unknown> }) {
  const [words, setWords] = useState<SkillWords>({ name: start.name, description: start.description, content: start.content, note: "" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (part: Partial<SkillWords>) => setWords((w) => ({ ...w, ...part }));
  const changed = (["name", "description", "content"] as const).some((k) => words[k].trim() !== start[k]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    await onSave(words).catch((e) => setProblem(messageOf(e)));
    setBusy(false);
  };
  return (
    <form className="panel skill-form" onSubmit={(e) => void save(e)}>
      <label className="field">Nazwa<input required maxLength={80} value={words.name} onChange={(e) => change({ name: e.target.value })} /></label>
      <label className="field">Kiedy używać<input required maxLength={300} value={words.description} placeholder="Np. gdy odpowiedź trafi do klienta" onChange={(e) => change({ description: e.target.value })} /></label>
      <label className="field">Treść<textarea required maxLength={6000} rows={14} value={words.content} placeholder="Co agent ma robić i czego unikać" onChange={(e) => change({ content: e.target.value })} /></label>
      {noted && <label className="field">Co się zmieniło (opcjonalnie)<input maxLength={200} value={words.note} onChange={(e) => change({ note: e.target.value })} /></label>}
      {children}
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="row"><button className="primary" disabled={busy || !changed}>{action}</button></div>
    </form>
  );
}
