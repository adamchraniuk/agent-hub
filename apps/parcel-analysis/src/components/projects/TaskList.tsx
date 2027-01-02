import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { named } from "@/lib/names";
import type { Task } from "@/lib/project";

export interface ListedTask {
  task: Task;
  id: string;
  title: string;
  href: string;
}
export const today = () => new Date().toLocaleDateString("sv-SE");
/** Late ones first, and those without a date last. */
export const byDate = (a: ListedTask, b: ListedTask) => (a.task.due || "9999").localeCompare(b.task.due || "9999");

export function TaskList({ tasks, label, onChange }: { tasks: ListedTask[]; label: string; onChange: (one: ListedTask, change: Partial<Task>) => Promise<boolean> }) {
  return <ul className="todo" aria-label={label}>{tasks.map((one) => <Row key={`${one.id} ${one.task.id}`} one={one} onChange={(change) => onChange(one, change)} />)}</ul>;
}

function Row({ one: { task, title, href }, onChange }: { one: ListedTask; onChange: (change: Partial<Task>) => Promise<boolean> }) {
  const say = useSay();
  const language = useLanguage();
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useUnsaved(result !== null && result.trim() !== task.result);
  const name = named(task.title);
  const date = new Date(`${task.due}T12:00`);
  const late = !task.done && task.due !== "" && task.due < today();
  const change = async (next: Partial<Task>) => {
    if (busy) return;
    setBusy(true);
    const saved = await onChange(next);
    setBusy(false);
    if (saved) setResult(null);
  };
  const close = () => { setResult(null); setTimeout(() => button.current?.focus()); };
  return (
    <li className={task.done ? "done" : undefined} data-testid="task">
      <span className="due">{task.due && !Number.isNaN(date.valueOf()) ? <time className={late ? "late" : undefined} dateTime={task.due}>{date.toLocaleDateString(localeOf(language), { day: "numeric", month: "short", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) })}{late && <span className="vh">, {say("po terminie", "late")}</span>}</time> : say("bez terminu", "no date")}</span>
      <span><b>{name}</b><small><a href={href}>{title}</a>{task.person && `, ${named(task.person)}`}{task.done && `. ${say("Wynik:", "Result:")} ${task.result}`}</small></span>
      {task.done ? <button type="button" disabled={busy} aria-label={`${say("Przywróć", "Bring back")}: ${name}`} onClick={() => void change({ done: false })}>{say("Przywróć", "Bring back")}</button>
        : result === null && <button ref={button} type="button" aria-label={`${say("Zrobione", "Done")}: ${name}`} onClick={() => setResult(task.result)}>{say("Zrobione", "Done")}</button>}
      {result !== null && !task.done && (
        <form onSubmit={(e) => { e.preventDefault(); if (result.trim()) void change({ done: true, result: result.trim() }); }} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
          <input autoFocus required aria-label={say("Wynik", "Result")} placeholder={say("Jaki jest wynik?", "What is the result?")} maxLength={1500} value={result} onChange={(e) => setResult(e.target.value)} />
          <button type="submit" className="main" disabled={busy || !result.trim()}>{say("Zapisz", "Save")}</button>
          <button type="button" className="txt" onClick={close}>{say("Anuluj", "Cancel")}</button>
        </form>
      )}
    </li>
  );
}
