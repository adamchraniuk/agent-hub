"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_VALUES, gardenZoning } from "@/lib/agent/zoning";
import { withUser } from "@/lib/card";
import { undoEdit } from "@/lib/edits";
import type { Project, ProjectPatch, Variant } from "@/lib/project";
import { checkLayout, zoneAllows } from "@/lib/rules/check";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { api, type AppState } from "./api";
import { CardTab } from "./CardTab";
import { DecisionTab } from "./DecisionTab";
import { Drawing } from "./Drawing";
import { LayoutTab } from "./LayoutTab";
import { MapPicker, type MapStart } from "./MapPicker";
import { PlanTab } from "./PlanTab";
import { useHost } from "./useHost";

const TABS = [["card", "Karta"], ["plan", "Plan"], ["intent", "Zamierzenie"], ["layout", "Układ"], ["decision", "Decyzja"]] as const;
type Tab = (typeof TABS)[number][0];

export function Workspace() {
  const [app, setApp] = useState<AppState | null>(null);
  const [plain, setCard] = useState<ParcelCard | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [tab, setTab] = useState<Tab>("card");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [map, setMap] = useState(false);
  const [start, setStart] = useState<MapStart | null>(null);
  const card = useMemo(() => plain && (project ? withUser(plain, project) : plain), [plain, project?.zoneSymbol, project?.assumptions]);
  const current = useRef("");
  const wanted = useRef("");
  const framed = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<{ id: string; patch: ProjectPatch; timer: ReturnType<typeof setTimeout> } | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const flush = useCallback(() => {
    const p = pending.current;
    if (p) {
      clearTimeout(p.timer);
      pending.current = null;
      queue.current = queue.current.then(() => api.save(p.id, p.patch)).catch(fail);
    }
    return queue.current;
  }, []);

  /** Shows a change at once and stores it shortly after, so that dragging does not send a request per pixel. */
  const save = useCallback((patch: ProjectPatch) => {
    const id = current.current;
    setProject((p) => (p && p.parcelId === id ? ({ ...p, ...patch } as Project) : p));
    if (pending.current && pending.current.id !== id) void flush();
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { id, patch: { ...pending.current?.patch, ...patch }, timer: setTimeout(() => void flush(), 250) };
  }, [flush]);

  const open = useCallback(async (id: string, refresh = false, stay = false) => {
    wanted.current = id;
    setBusy("parcel");
    setError("");
    if (!refresh && !stay) {
      setTab("card");
      setActive(0);
      setSelected(null);
      setPicking(false);
    }
    try {
      await flush();
      const data = await api.parcel(id, refresh);
      if (wanted.current !== id) return;
      current.current = id;
      setCard(data.card);
      setMap(false);
      if (!framed.current) history.replaceState(null, "", `?parcel=${encodeURIComponent(id)}`);
      setProject(pending.current?.id === id ? ({ ...data.project, ...pending.current.patch } as Project) : data.project);
      if (stay || framed.current) {
        const { variants, zoning } = data.project;
        if (variants.length) setTab("layout");
        else if (zoning && !zoning.confirmed) setTab("plan");
      }
      if (data.stale) setError(data.stale);
    } catch (e) {
      if (wanted.current === id) fail(e);
    } finally {
      if (wanted.current === id) setBusy(null);
    }
  }, [flush]);

  useEffect(() => {
    api.state().then((s) => {
      setApp(s);
      const query = new URLSearchParams(location.search);
      framed.current = query.get("embed") === "1";
      const first = query.get("parcel");
      if (first) return void open(first);
      const at = query.get("at")?.split(",").map(Number);
      setStart(at?.length === 3 && at.every(Number.isFinite) ? { at: [at[0]!, at[1]!], zoom: at[2]! } : { at: null, zoom: 6 });
    }).catch(fail);
  }, [open]);

  const host = useHost(card ? { parcel: card.id, variant: active } : null);
  const seen = useRef("");
  useEffect(() => {
    if (!host.version || host.version === seen.current) return;
    const first = !seen.current;
    seen.current = host.version;
    if (first || !current.current) return;
    void open(current.current, false, true);
  }, [host.version, open]);

  const work = async (name: string, action: (id: string) => Promise<Project & { notice?: string }>): Promise<boolean> => {
    const id = current.current;
    setBusy(name);
    setError("");
    try {
      await flush();
      const { notice, ...next } = await action(id);
      if (current.current === id) {
        setProject(next);
        if (notice) setError(notice);
      }
      return true;
    } catch (e) {
      if (current.current === id) fail(e);
      return false;
    } finally {
      if (current.current === id) setBusy(null);
    }
  };

  const skill = app?.skills.find((s) => s.id === project?.skillId) ?? null;
  const garden = skill?.rules.use === "garden";
  const checks = useMemo(
    () => (card && project && skill && (project.zoning || garden) ? project.variants.map((v) => checkLayout(card, gardenZoning(project.zoning, card), skill.rules, project.assumptions, v.layout, project.brief)) : []),
    [card, project, skill, garden],
  );
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  const choose = (id: string) => { if (card || !host.pick(id)) void open(id); };
  if (app && start && !card) return (
    <main className={host.framed ? "workspace framed" : "workspace"}>
      {!host.framed && <header className="top"><h1>Wybierz działkę</h1><p>Dowolną w Polsce. Agent zmierzy ją, sprawdzi plan i ułoży na niej dom, usługi albo ogród.</p><a href={app.account.url}>{app.account.name}</a></header>}
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>Ukryj</button></p>}
      <MapPicker start={start} busy={busy !== null || host.busy} parcels={host.framed ? [] : app.parcels} onPick={choose} />
    </main>
  );
  if (!app || !card || !project) return <main className="loading">{error ? <p className="error" role="alert">{error}</p> : <p>Wczytuję działkę…</p>}</main>;

  const variant = project.variants[active];
  const elements = checks[active] && variant ? variant.layout.elements : [];
  const marked = (status: string) => new Set(checks[active]?.results.filter((r) => r.status === status).flatMap((r) => r.elements));
  const edit = (change: (elements: LayoutElement[], v: Variant) => LayoutElement[]) => {
    if (busy === "layouts" || busy === "revise" || host.busy) return;
    save({ variants: project.variants.map((v, i) => (i === active ? { ...v, edited: true, base: v.base ?? v.layout.elements, layout: { ...v.layout, elements: change(v.layout.elements, v) } } : v)) });
  };
  const move = (id: string, change: Partial<LayoutElement>) => edit((all) => all.map((e) => (e.id === id ? { ...e, ...change } : e)));
  const remove = (id: string) => {
    edit((all) => all.filter((e) => e.id !== id));
    setSelected(null);
  };
  onKey.current = (e) => {
    const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea");
    if ((e.key !== "Backspace" && e.key !== "Delete") || typing || map || busy || host.busy || tab !== "layout" || !elements.some((x) => x.id === selected)) return;
    e.preventDefault();
    remove(selected!);
  };
  const addTask = (title: string, about: string) => {
    if (project.tasks.some((t) => t.about === about && !t.done)) return setTab("decision");
    save({ tasks: [...project.tasks, { id: crypto.randomUUID(), title, about, person: app.team[0] ?? "", due: "", done: false, result: "" }] });
    setTab("decision");
  };
  const generate = async () => {
    if (await work("layouts", api.layouts)) {
      setActive(0);
      setSelected(null);
      setTab("layout");
    }
  };
  const allowed = app.skills.filter((s) => zoneAllows(card, s.rules.zones));
  const confirmed = Boolean(project.zoning?.confirmed);

  return (
    <main className={host.framed ? "workspace framed" : "workspace"}>
      {host.busy && <p className="working" role="status">Agent pracuje nad tą działką w czacie. Edycja wróci, gdy skończy.</p>}
      {!host.framed && <header className="top">
        <h1>Karta działki</h1>
        <p><strong>{card.id}</strong> <small>{card.region}, {card.commune}</small></p>
        <button type="button" onClick={() => setMap(true)}>Zmień działkę</button>
        <span className={app.model.ready && !app.model.fake ? "model" : "model off"}>{app.model.fake ? "Model testowy: zapisane odpowiedzi" : app.model.ready ? app.model.name : "Model niedostępny"}</span>
        <a href={app.account.url}>{app.account.name}</a>
      </header>}
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>Ukryj</button></p>}
      <div className="columns" inert={host.busy}>
        <Drawing key={card.id} garden={garden} card={card} elements={elements} failing={marked("fail")} verify={marked("verify")} selected={selected} access={project.assumptions.access} picking={picking} zones={skill?.rules.zones}
          onSelect={(id) => { setSelected(id); if (id) setTab("layout"); }} onMove={move}
          onPick={(p) => { save({ assumptions: { access: [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100] } }); setPicking(false); }} />
        <aside className="panel" aria-busy={busy !== null}>
          <nav role="tablist" aria-label="Kroki">
            {TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}
          </nav>
          <div className="content" key={card.id}>
            {tab === "card" && <CardTab card={card} tasks={project.tasks} busy={busy !== null} onRefresh={() => void open(card.id, true)} onTask={addTask} />}
            {tab === "plan" && <PlanTab card={card} zoneSymbol={project.zoneSymbol ?? ""} onZone={(zoneSymbol) => save({ zoneSymbol })} zoning={project.zoning} buildingType={project.brief.buildingType} canRead={app.model.ready} message={app.model.message} busy={busy === "zoning"}
              onRead={() => void work("zoning", api.zoning)} onChange={(zoning) => save({ zoning })}
              onManual={() => save({ zoning: { origin: "manual", quotes: [], conditions: [], allowedBuildings: [], values: EMPTY_VALUES, confirmed: false } })} />}
            {tab === "intent" && (
              <>
                <section>
                  <h2>Co ma powstać</h2>
                  <label htmlFor="type">Typ zabudowy</label>
                  <input id="type" maxLength={200} value={project.brief.buildingType} placeholder="np. dom jednorodzinny, sklep, ogród" onChange={(e) => save({ brief: { ...project.brief, buildingType: e.target.value } })} />
                  <label htmlFor="floor">Minimalna powierzchnia kondygnacji (m²)</label>
                  <input id="floor" type="number" min={1} value={project.brief.minArea ?? ""} onChange={(e) => save({ brief: { ...project.brief, minArea: Number(e.target.value) > 0 ? Number(e.target.value) : null } })} />
                  <label htmlFor="wishes">Wymagania własnymi słowami</label>
                  <textarea id="wishes" rows={3} maxLength={1500} value={project.brief.wishes} onChange={(e) => save({ brief: { ...project.brief, wishes: e.target.value } })} />
                </section>
                <section>
                  <h2>{garden ? "Wjazd dla auta" : "Zjazd z drogi"}</h2>
                  <p>{project.assumptions.access ? "Miejsce zjazdu to Twoje założenie. Na rysunku oznacza je czerwony punkt." : garden ? "Nie wskazano. Agent odczyta wjazd ze zdjęcia." : "Nie wskazano. Agent wybierze miejsce przy granicy z drogą."}</p>
                  <div className="row">
                    <button type="button" aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? "Kliknij granicę na rysunku…" : "Wskaż na rysunku"}</button>
                    {project.assumptions.access && <><button type="button" onClick={() => save({ assumptions: { access: null } })}>Usuń</button><button type="button" onClick={() => addTask("Sprawdź: zjazd w założonym miejscu", "Zjazd na działkę")}>Dodaj zadanie</button></>}
                  </div>
                </section>
                <section>
                  <h2>Skill</h2>
                  {allowed.length ? (
                    <>
                      <div className="row"><button type="button" disabled={busy !== null} onClick={() => void work("suggest", api.suggest)}>{busy === "suggest" ? "Wybieram…" : "Zaproponuj na podstawie opisu"}</button></div>
                      {app.skills.map((s) => {
                        const fits = allowed.includes(s);
                        return <label key={s.id} className={`skill ${fits ? "" : "off"}`}><input type="radio" name="skill" checked={project.skillId === s.id} disabled={!fits || busy !== null} onChange={() => save({ skillId: s.id, skillReason: "Wybór użytkownika.", variants: [] })} /><span><strong>{s.title}</strong><small>{fits ? s.description : "Strefa nie dopuszcza tej zabudowy."}</small></span></label>;
                      })}
                      {project.skillReason && <p><small>{project.skillReason}</small></p>}
                      {skill && <details><summary>Treść skilla: {skill.title}</summary><pre>{skill.guidance}</pre><pre>{JSON.stringify(skill.rules.rules, null, 1)}</pre></details>}
                    </>
                  ) : <p className="warn">Żaden skill nie pasuje do strefy {card.localPlan?.zone || card.generalPlan?.zone}.</p>}
                </section>
                <section>
                  {!confirmed && !garden && <p className="warn">Najpierw zatwierdź parametry w zakładce „Plan”.</p>}
                  {!app.model.ready && <p className="warn">{app.model.message}</p>}
                  <button type="button" className="primary" disabled={busy !== null || (!confirmed && !garden) || !skill || !allowed.includes(skill) || !app.model.ready} onClick={() => void generate()}>{garden ? (busy === "layouts" ? "Projektuję dwa ogrody…" : "Zaprojektuj dwa warianty ogrodu") : busy === "layouts" ? "Układam dwa warianty…" : "Ułóż dwa warianty"}</button>
                  {garden && <p><small>Projekt powstaje na podstawie zdjęcia lotniczego i zajmuje zwykle 2–4 minuty. Zdjęcie działki trafia do modelu.</small></p>}
                </section>
              </>
            )}
            {tab === "layout" && <LayoutTab garden={garden} parcelId={card.id} project={project} checks={checks} active={active} selected={elements.find((e) => e.id === selected) ?? null} busy={busy !== null} ready={app.model.ready}
              onActive={(i) => { setActive(i); setSelected(null); }} onSelect={(id) => setSelected(id || null)} onMove={move} onRemove={remove} onUndo={(id) => edit((all, v) => undoEdit(v.base ?? all, all, id))} onTask={addTask}
              onRevise={(request) => work("revise", (id) => api.revise(id, active, request))} />}
            {tab === "decision" && <DecisionTab project={project} team={app.team} onDecision={(decision) => save({ decision })} onTasks={(tasks) => save({ tasks })} />}
          </div>
        </aside>
      </div>
      {map && (
        <Dialog title="Zmień działkę" onClose={() => setMap(false)}>
          <MapPicker start={{ at: null, zoom: 6 }} card={card} busy={busy !== null} parcels={app.parcels} onPick={choose} />
        </Dialog>
      )}
    </main>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="map-dialog" aria-label={title} onClose={onClose}>
      <header><p><strong>{title}</strong></p><button type="button" onClick={() => box.current?.close()}>Zamknij</button></header>
      {children}
    </dialog>
  );
}
