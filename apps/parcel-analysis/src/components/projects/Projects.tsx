import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "ui/react";
import type { Step } from "@/lib/asked";
import { counted } from "@/lib/counted";
import { named, VERDICTS } from "@/lib/names";
import { plotNumbers } from "@/lib/parcelId";
import type { Task } from "@/lib/project";
import { isWaiting, type ListedProject } from "@/lib/projectList";
import { AccountMenu } from "../AccountMenu";
import { num } from "../api";
import type { Host, View } from "../useHost";
import { useReload } from "../useReload";
import { useWidth } from "../useWidth";
import { PlotSheet, sizeOf } from "./PlotSheet";
import { ProjectName } from "./ProjectName";
import { byDate, type ListedTask, TaskList } from "./TaskList";
import { useProjects } from "./useProjects";

export type Place = "projects" | "tasks";
interface Props {
  place: Place;
  host: Host;
  /** The list stands in the window of the hub, without an account of its own. */
  embedded?: boolean;
  /** The list is a page of the app in the hub, whose column has the places. */
  app?: { hub: string; onGo: (view: View) => void };
  account: { name: string; url: string } | null;
}

/** Pixels for a metre, when everything fits. */
const SCALE = 4.3;
const LEAST = { width: 150, height: 110 };
const HIGHEST = 420;
const NEAREST = 3;
const PLACES: Record<string, { tab: string }> = { "/projects": { tab: "projects" }, "/projects/tasks": { tab: "tasks" } };

export function Projects({ place, embedded, host, app, account }: Props) {
  const say = useSay();
  const language = useLanguage();
  const { projects, error, setError, stuck, again, save } = useProjects();
  const [words, setWords] = useState("");
  const [told, setTold] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const renamed = useRef("");
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box, projects !== null);

  /** In the app the address is that of the hub, so that a new tab opens there too. */
  const link = (path: string, query: Record<string, string> = {}) => {
    if (app) return `${app.hub}/apps/plots/${PLACES[path]?.tab ?? (query.parcel ? "projects" : "new")}${query.parcel ? `?${new URLSearchParams(query)}` : ""}`;
    const all = new URLSearchParams({ ...query, ...(embedded && { embed: "1" }) });
    return all.size ? `${path}?${all}` : path;
  };
  const day = (at: string, month: "long" | "short") => new Date(at).toLocaleDateString(localeOf(language), { day: "numeric", month });
  const all = projects ?? [];
  const numbers = plotNumbers(all.flatMap((p) => p.plots));
  const short = new Map(all.map((p) => [p.id, numbers.splice(0, p.plots.length)]));
  const plotsText = (p: ListedProject) => { const own = short.get(p.id)!; return own.length > 1 ? say(`Działki ${own.join(", ")}`, `Plots ${own.join(", ")}`) : say(`Działka ${own[0]}`, `Plot ${own[0]}`); };
  const titleOf = (p: ListedProject) => p.name || plotsText(p);
  const follow = (event: MouseEvent) => {
    const { href } = (event.target as Element).closest("a") ?? {};
    if (!app || !href || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const { pathname, searchParams } = new URL(href);
    const tab = pathname.split("/").at(-1)!;
    app.onGo({ ...(tab !== "projects" && { tab }), ...Object.fromEntries(searchParams) });
  };
  const hrefOf = (p: ListedProject, step?: Step) => link("/", { parcel: p.id, ...(p.shapes.length > 0 && { variant: String(p.variant), step: "design" }), ...(step && { step }) });

  const tasks = all.flatMap((p) => p.tasks.map((task): ListedTask => ({ task, id: p.id, title: titleOf(p), href: hrefOf(p, task.step) })));
  const open = tasks.filter(({ task }) => !task.done).sort(byDate);
  const done = tasks.filter(({ task }) => task.done).sort(byDate).reverse();
  const change = async ({ id, task }: ListedTask, next: Partial<Task>) => {
    const saved = await save(id, { tasks: all.find((p) => p.id === id)!.tasks.map((t) => (t.id === task.id ? { ...t, ...next } : t)) });
    if (saved) {
      setTold(next.done ? say(`Zrobione: ${named(task.title)}.`, `Done: ${named(task.title)}.`) : say(`Przywrócone: ${named(task.title)}.`, `Brought back: ${named(task.title)}.`));
      setTimeout(() => status.current?.focus());
    }
    return saved;
  };
  const rename = (p: ListedProject) => <ProjectName key={p.id} project={p.id} back={renamed} name={p.name} title={titleOf(p)} onSave={(name) => save(p.id, { name })} />;

  const broken = all.filter(isWaiting);
  const counting = all.filter((p) => p.state.kind === "counting").length;
  useReload(host.version, again);
  const number = projects && !counting ? broken.length : null;
  useEffect(() => { if (app && number !== null) host.changed(); }, [number]);
  const asked = words.trim().toLocaleLowerCase(localeOf(language));
  const first = asked ? undefined : broken[0] ?? all[0];
  const rest = all.filter((p) => p !== first && [p.name, p.commune, ...p.plots, ...short.get(p.id)!].some((text) => text.toLocaleLowerCase(localeOf(language)).includes(asked)));
  const sizes = all.map(sizeOf);
  const scale = Math.min(SCALE, width / Math.max(1, ...sizes.map(([w]) => w)), HIGHEST / Math.max(1, ...sizes.map(([, h]) => h)));
  const sheetSize = (p: ListedProject) => { const [w, h] = sizeOf(p); return { scale, width: Math.max(LEAST.width, w * scale), height: Math.max(LEAST.height, h * scale) }; };

  const facts = (p: ListedProject) => [p.name && plotsText(p), p.commune, p.area !== null && `${num(p.area, 0)}\u00a0m²`].filter(Boolean).join(", ");
  const stateOf = (p: ListedProject) => {
    const { state } = p;
    if (state.kind === "broken") return <span className="flag">{say(`Złamane zasady: ${state.fails}`, `Broken rules: ${state.fails}`)}</span>;
    if (state.kind === "decided") return <span className="decided">{VERDICTS[state.verdict][language]}</span>;
    const text = { kept: say("Bez złamanych zasad", "No broken rules"), empty: say("Bez układu", "No layout yet"), counting: say("Zasady jeszcze niepoliczone", "Rules not counted yet"), unchecked: p.ground ? say("Zasady niesprawdzone", "Rules not checked") : say("Brak zapisanych danych działki", "No saved data of the plot") };
    return <span>{text[state.kind]}</span>;
  };

  const tabs = [["projects", "/projects", say("Projekty", "Projects")], ["tasks", "/projects/tasks", say("Zadania", "Tasks")]] as const;
  const header = (
    <header className="desk-top">
      {!embedded && <strong>{say("Działki", "Plots")}</strong>}
      <nav aria-label={say("Miejsca", "Places")}>{tabs.map(([key, path, name]) => <a key={key} href={link(path)} aria-current={place === key ? "page" : undefined}>{name}</a>)}</nav>
      <a className="new" href={link("/")}><Icon name="plus" />{say("Nowa działka", "New plot")}</a>
      {!embedded && account && <AccountMenu account={account} />}
    </header>
  );
  const problem = error && <p className="error" role="alert">{error} <button type="button" className="s" onClick={stuck || !projects ? again : () => setError("")}>{stuck || !projects ? say("Spróbuj ponownie", "Try again") : say("Ukryj", "Hide")}</button></p>;
  const page = (content: ReactNode) => <div className="projects" onClick={follow}>{app ? null : header}{problem}<main ref={box}>{content}</main></div>;
  if (!projects) return page(!error && <p role="status">{say("Wczytuję projekty…", "Loading the projects…")}</p>);
  const ready = <p ref={status} className="told" role="status" tabIndex={-1}>{told}</p>;

  if (place === "tasks") return page(
    <>
      <h1>{tasks.length ? say("Zadania ze wszystkich działek", "Tasks of all plots") : say("Nie ma jeszcze zadań", "There are no tasks yet")}</h1>
      {!tasks.length && <p>{say("Zadanie dodasz w projekcie działki, przy danych do uzupełnienia i przy regułach do sprawdzenia.", "You can add a task in the project of a plot, at missing data and at rules to check.")}</p>}
      {ready}
      {tasks.length > 0 && !open.length && <p>{say("Wszystko jest zrobione.", "Everything is done.")}</p>}
      {open.length > 0 && <TaskList tasks={open} label={say("Do zrobienia", "To do")} onChange={change} />}
      {done.length > 0 && <section><h2>{say("Zrobione", "Done")}</h2><TaskList tasks={done} label={say("Zrobione", "Done")} onChange={change} /></section>}
    </>,
  );

  if (!all.length) return page(
    <>
      <h1>{say("Mapa jest jeszcze pusta", "The map is still empty")}</h1>
      <div className="sheet blank">
        <h2>{say("Od której działki zaczynamy?", "Which plot do we start with?")}</h2>
        <p>{say("Znajdziesz ją po adresie, po numerze albo na mapie.", "You can find it by its address, by its number or on the map.")}</p>
        <a className="new" href={link("/")}>{say("Wybierz działkę", "Choose a plot")}</a>
      </div>
    </>,
  );

  return page(
    <>
      <div className="head">
        <div>
          <h1>{counting ? say("Projekty działek", "Plot projects") : broken.length ? counted(broken.length, ["projekt łamie zasady", "projekty łamią zasady", "projektów łamie zasady"], ["project breaks the rules", "projects break the rules"]) : say("Nic nie czeka na poprawę", "Nothing waits for a correction")}</h1>
          <p>{counted(all.length, ["projekt", "projekty", "projektów"], ["project", "projects"])}, {say("ostatnia zmiana", "last change")} {day(all[0]!.changed, "long")}<span role="status">{counting > 0 && !stuck && `. ${say("Liczę zasady…", "Counting the rules…")}`}</span></p>
        </div>
        <input type="search" aria-label={say("Szukaj projektu", "Search the projects")} placeholder={say("Nazwa, numer albo miejscowość", "Name, number or place")} value={words} onChange={(e) => setWords(e.target.value)} />
      </div>
      {first && (
        <article className="sheet big" data-testid="first">
          <a href={hrefOf(first)} aria-label={`${say("Otwórz", "Open")}: ${titleOf(first)}`}><PlotSheet project={first} label={`${say("Plan", "Plan")}: ${titleOf(first)}`} /></a>
          <div className="block">
            <div><h2><a href={hrefOf(first)}>{titleOf(first)}</a></h2>{first.name && <p>{plotsText(first)}</p>}{rename(first)}</div>
            <dl>
              {first.commune && <div><dt>{say("Gmina", "Commune")}</dt><dd>{first.commune}</dd></div>}
              {first.area !== null && <div><dt>{say("Powierzchnia", "Area")}</dt><dd>{num(first.area, 0)} m²</dd></div>}
              <div><dt>{say("Zmiana", "Changed")}</dt><dd>{day(first.changed, "short")}</dd></div>
            </dl>
            {first.state.kind === "broken" ? <p className="mark"><small>{first.state.fails > 1 ? say(`Złamane zasady: ${first.state.fails}. Pierwsza: „${first.state.rule}”`, `Broken rules: ${first.state.fails}. The first: “${first.state.rule}”`) : say(`Złamana zasada: „${first.state.rule}”`, `Broken rule: “${first.state.rule}”`)}</small><b>{first.state.detail}</b></p> : <p>{stateOf(first)}</p>}
          </div>
        </article>
      )}
      {(rest.length > 0 || asked) && (
        <section aria-labelledby="rest">
          <div className="head">
            <h2 id="rest">{asked ? say(`Znalezione: ${rest.length}`, `Found: ${rest.length}`) : say("Pozostałe projekty", "The other projects")}</h2>
            {rest.length > 0 && <span className="scale"><i style={{ width: 10 * scale }} />{say("10 m, wszystkie w jednej skali", "10 m, all in one scale")}</span>}
          </div>
          {!rest.length && <p>{say("Żaden projekt nie pasuje. Spróbuj krótszego słowa albo samego numeru.", "No project matches. Try a shorter word or only the number.")}</p>}
          <ul className="sheets">
            {rest.map((p) => {
              const size = sheetSize(p);
              return (
                <li key={p.id} style={{ width: size.width }} data-testid="project">
                  <a href={hrefOf(p)}><span className="sheet"><PlotSheet project={p} size={size} label="" /></span><h3>{titleOf(p)}</h3></a>
                  <p>{facts(p)}</p>
                  <p>{say("zmiana", "changed")} {day(p.changed, "short")}</p>
                  <p>{stateOf(p)}</p>
                  {rename(p)}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!asked && (open.length > 0 || told) && (
        <section>
          <div className="head"><h2>{say("Najbliższe zadania", "The next tasks")}</h2><a href={link("/projects/tasks")}>{say("Wszystkie zadania", "All tasks")}</a></div>
          {ready}
          <TaskList tasks={open.slice(0, NEAREST)} label={say("Najbliższe zadania", "The next tasks")} onChange={change} />
        </section>
      )}
    </>,
  );
}
