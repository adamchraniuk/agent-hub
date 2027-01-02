"use client";

import { useSay } from "language/react";
import { type FormEvent, type ReactNode, useState } from "react";
import { useUnsaved } from "ui/react";
import { AGENT_IDS, agentNames, type AgentStatus, type SkillOwner } from "@/lib/contract";
import { messageOf, useApi } from "./api";
import { useWho } from "./Who";

export const OWNERS: SkillOwner[] = ["hub", ...AGENT_IDS];
export interface SkillSettings { enabled: boolean; shared: boolean; agents: SkillOwner[] }
export interface SkillWords { name: string; description: string; content: string; note: string }

/** The agents that answer now and take no skills. */
export function useRefusing(): SkillOwner[] {
  const { data } = useApi<{ agents: (AgentStatus & { id: SkillOwner })[] }>("/api/agents");
  return data?.agents.filter((a) => a.up && !a.skills).map((a) => a.id) ?? [];
}

export function SettingsFields({ value, refusing, onChange, disabled }: { value: SkillSettings; refusing: SkillOwner[]; onChange: (next: SkillSettings) => void; disabled?: boolean }) {
  const say = useSay();
  const { may } = useWho();
  return (
    <fieldset className="choices" disabled={disabled}>
      <legend>{say("Kto z niego korzysta", "Who uses it")}</legend>
      {OWNERS.map((id) => (
        <label key={id}><input type="checkbox" checked={value.agents.includes(id)} onChange={(e) => onChange({ ...value, agents: e.target.checked ? [...value.agents, id] : value.agents.filter((a) => a !== id) })} />{agentNames(say)[id]}{refusing.includes(id) && <span className="flag warn">{say("nie przyjmuje skilli", "takes no skills")}</span>}</label>
      ))}
      {may("admin") && <label className="switch"><input type="checkbox" checked={value.shared} onChange={(e) => onChange({ ...value, shared: e.target.checked })} />{say("Dla wszystkich", "For everyone")}<span className="quiet">{say("Działa w rozmowach każdej osoby, także gości.", "Works in the conversations of every person, also guests.")}</span></label>}
      <label className="switch"><input type="checkbox" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} />{say("Włączony", "On")}</label>
    </fieldset>
  );
}

/** The words of a skill. Saving them always makes a version, so the button works only when something has changed. */
export function SkillForm({ start, action, noted, children, onSave }: { start: Omit<SkillWords, "note">; action: string; noted?: boolean; children?: ReactNode; onSave: (words: SkillWords) => Promise<unknown> }) {
  const say = useSay();
  const [words, setWords] = useState<SkillWords>({ name: start.name, description: start.description, content: start.content, note: "" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (part: Partial<SkillWords>) => setWords((w) => ({ ...w, ...part }));
  const changed = (["name", "description", "content"] as const).some((k) => words[k].trim() !== start[k]);
  useUnsaved(changed || !!words.note.trim(), true);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    await onSave(words).catch((e) => setProblem(messageOf(e)));
    setBusy(false);
  };
  return (
    <form className="skill-form" onSubmit={(e) => void save(e)}>
      <label className="field">{say("Nazwa", "Name")}<input required maxLength={80} value={words.name} onChange={(e) => change({ name: e.target.value })} /></label>
      <label className="field">{say("Kiedy używać", "When to use it")}<input required maxLength={300} value={words.description} placeholder={say("Np. gdy odpowiedź trafi do klienta", "E.g. when the answer goes to a customer")} onChange={(e) => change({ description: e.target.value })} /></label>
      <label className="field">{say("Treść", "Content")}<textarea required maxLength={6000} rows={14} value={words.content} placeholder={say("Co agent ma robić i czego unikać", "What the agent should do and what to avoid")} onChange={(e) => change({ content: e.target.value })} /></label>
      {noted && <label className="field">{say("Co się zmieniło (opcjonalnie)", "What has changed (optional)")}<input maxLength={200} value={words.note} onChange={(e) => change({ note: e.target.value })} /></label>}
      {children}
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="row"><button className="main" disabled={busy || !changed}>{action}</button></div>
    </form>
  );
}
