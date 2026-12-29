import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type FormEvent, useState } from "react";
import { named, VERDICTS } from "@/lib/names";
import type { Decision, Project, Task } from "@/lib/project";

const CHOICES = Object.keys(VERDICTS) as Decision["verdict"][];

interface Props {
  project: Project;
  team: string[];
  onDecision: (d: Decision) => void;
  onTasks: (t: Task[]) => void;
}

export function DecisionTab({ project, team, onDecision, onTasks }: Props) {
  const say = useSay();
  const language = useLanguage();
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
        <h2>{say("Decyzja", "Decision")}</h2>
        <form onSubmit={save}>
          <fieldset><legend>{say("Co dalej z działką", "What next with the plot")}</legend>{CHOICES.map((v) => <label key={v}><input type="radio" name="verdict" checked={verdict === v} onChange={() => setVerdict(v)} /> {VERDICTS[v][language]}</label>)}</fieldset>
          <label htmlFor="reason">{say("Powód", "Reason")}</label>
          <textarea id="reason" rows={3} maxLength={1500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <label htmlFor="who">{say("Kto decyduje", "Who decides")}</label>
          <select id="who" value={person} onChange={(e) => setPerson(e.target.value)}>{team.map((t) => <option key={t} value={t}>{named(t)}</option>)}</select>
          <button type="submit" className="primary" disabled={!reason.trim()}>{say("Zapisz decyzję", "Save the decision")}</button>
        </form>
        {project.decision && <p className="good" role="status">{say("Zapisano:", "Saved:")} {VERDICTS[project.decision.verdict][language]}, {named(project.decision.person)}, {new Date(project.decision.at).toLocaleString(localeOf(language))}.</p>}
      </section>
      <section>
        <h2>{say("Zadania", "Tasks")}</h2>
        {!project.tasks.length && <p>{say("Brak zadań. Dodasz je przy brakach na karcie i przy regułach do sprawdzenia.", "No tasks. You can add them at the gaps on the card and at the rules to check.")}</p>}
        <ul className="tasks">
          {project.tasks.map((t) => <TaskRow key={t.id} task={t} team={team} onChange={(c) => update(t.id, c)} onRemove={() => onTasks(project.tasks.filter((x) => x.id !== t.id))} />)}
        </ul>
      </section>
    </>
  );
}

function TaskRow({ task, team, onChange, onRemove }: { task: Task; team: string[]; onChange: (c: Partial<Task>) => void; onRemove: () => void }) {
  const say = useSay();
  const [result, setResult] = useState(task.result);
  return (
    <li className={task.done ? "done" : ""} data-testid="task">
      <strong>{named(task.title)}</strong>
      <div className="row">
        <select aria-label={say("Osoba", "Person")} value={task.person} disabled={task.done} onChange={(e) => onChange({ person: e.target.value })}>{team.map((p) => <option key={p} value={p}>{named(p)}</option>)}</select>
        <input aria-label={say("Termin", "Due date")} type="date" value={task.due} disabled={task.done} onChange={(e) => onChange({ due: e.target.value })} />
      </div>
      {task.done ? <p>{say("Wynik:", "Result:")} {task.result}</p> : <input aria-label={say("Wynik", "Result")} placeholder={say("Wynik sprawdzenia", "Result of the check")} maxLength={1500} value={result} onChange={(e) => setResult(e.target.value)} />}
      <div className="row">
        {task.done ? <button type="button" onClick={() => onChange({ done: false })}>{say("Otwórz ponownie", "Open again")}</button> : <button type="button" disabled={!result.trim()} onClick={() => onChange({ done: true, result: result.trim() })}>{say("Zamknij z wynikiem", "Close with the result")}</button>}
        <button type="button" onClick={onRemove}>{say("Usuń", "Remove")}</button>
      </div>
    </li>
  );
}
