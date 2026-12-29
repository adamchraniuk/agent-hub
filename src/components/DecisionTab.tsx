import { type FormEvent, useState } from "react";
import type { Decision, Project, Task } from "@/lib/project";

const VERDICTS: [Decision["verdict"], string][] = [["continue", "Analizujemy dalej"], ["hold", "Wstrzymane"], ["reject", "Odrzucone"]];

interface Props {
  project: Project;
  team: string[];
  onDecision: (d: Decision) => void;
  onTasks: (t: Task[]) => void;
}

export function DecisionTab({ project, team, onDecision, onTasks }: Props) {
  const [verdict, setVerdict] = useState<Decision["verdict"]>(project.decision?.verdict ?? "continue");
  const [reason, setReason] = useState(project.decision?.reason ?? "");
  const [person, setPerson] = useState(project.decision?.person ?? team[0] ?? "");
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim()) onDecision({ verdict, reason: reason.trim(), person, at: new Date().toISOString() });
  };
  const update = (id: string, change: Partial<Task>) => onTasks(project.tasks.map((t) => (t.id === id ? { ...t, ...change } : t)));
  return (
    <>
      <section>
        <h2>Decyzja</h2>
        <form onSubmit={save}>
          <fieldset><legend>Co dalej z działką</legend>{VERDICTS.map(([v, name]) => <label key={v}><input type="radio" name="verdict" checked={verdict === v} onChange={() => setVerdict(v)} /> {name}</label>)}</fieldset>
          <label htmlFor="reason">Powód</label>
          <textarea id="reason" rows={3} maxLength={1500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <label htmlFor="who">Kto decyduje</label>
          <select id="who" value={person} onChange={(e) => setPerson(e.target.value)}>{team.map((t) => <option key={t}>{t}</option>)}</select>
          <button type="submit" className="primary" disabled={!reason.trim()}>Zapisz decyzję</button>
        </form>
        {project.decision && <p className="good" role="status">Zapisano: {VERDICTS.find(([v]) => v === project.decision!.verdict)![1]}, {project.decision.person}, {new Date(project.decision.at).toLocaleString("pl-PL")}.</p>}
      </section>
      <section>
        <h2>Zadania</h2>
        {!project.tasks.length && <p>Brak zadań. Dodasz je przy brakach na karcie i przy regułach do sprawdzenia.</p>}
        <ul className="tasks">
          {project.tasks.map((t) => <TaskRow key={t.id} task={t} team={team} onChange={(c) => update(t.id, c)} onRemove={() => onTasks(project.tasks.filter((x) => x.id !== t.id))} />)}
        </ul>
      </section>
    </>
  );
}

function TaskRow({ task, team, onChange, onRemove }: { task: Task; team: string[]; onChange: (c: Partial<Task>) => void; onRemove: () => void }) {
  const [result, setResult] = useState(task.result);
  return (
    <li className={task.done ? "done" : ""} data-testid="task">
      <strong>{task.title}</strong>
      <div className="row">
        <select aria-label="Osoba" value={task.person} disabled={task.done} onChange={(e) => onChange({ person: e.target.value })}>{team.map((p) => <option key={p}>{p}</option>)}</select>
        <input aria-label="Termin" type="date" value={task.due} disabled={task.done} onChange={(e) => onChange({ due: e.target.value })} />
      </div>
      {task.done ? <p>Wynik: {task.result}</p> : <input aria-label="Wynik" placeholder="Wynik sprawdzenia" maxLength={1500} value={result} onChange={(e) => setResult(e.target.value)} />}
      <div className="row">
        {task.done ? <button type="button" onClick={() => onChange({ done: false })}>Otwórz ponownie</button> : <button type="button" disabled={!result.trim()} onClick={() => onChange({ done: true, result: result.trim() })}>Zamknij z wynikiem</button>}
        <button type="button" onClick={onRemove}>Usuń</button>
      </div>
    </li>
  );
}
