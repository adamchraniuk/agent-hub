"use client";

import type { Both } from "language";
import { LanguageSwitch, useLanguage, useSay } from "language/react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_VALUES, gardenZoning } from "@/lib/agent/zoning";
import { withUser } from "@/lib/card";
import { showSpecies, type Species, speciesById } from "@/lib/garden/catalogue";
import type { Moment } from "@/lib/garden/growth";
import { changeCount, insideOf, plantAt } from "@/lib/garden/planting";
import { undoEdit } from "@/lib/edits";
import { skillDescription, skillTitle } from "@/lib/names";
import type { Project, ProjectPatch, Variant } from "@/lib/project";
import { checkLayout, zoneAllows } from "@/lib/rules/check";
import type { Point } from "@/lib/geo/polygon";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { api, type AppState, Refused } from "./api";
import { CardTab } from "./CardTab";
import { DecisionTab } from "./DecisionTab";
import { Drawing } from "./Drawing";
import { LayoutTab } from "./LayoutTab";
import { MapPicker, type MapStart } from "./MapPicker";
import { PlanTab } from "./PlanTab";
import { START } from "./TimeBar";
import { useHost } from "./useHost";
import { Walk } from "./Walk";

/** An admin may hide or change a Species while somebody has it in hand. */
const LOOK_AGAIN_MS = 5000;
const TABS = { card: { pl: "Karta", en: "Card" }, plan: { pl: "Plan", en: "Plan" }, intent: { pl: "Zamierzenie", en: "Brief" }, layout: { pl: "Układ", en: "Layout" }, decision: { pl: "Decyzja", en: "Decision" } } satisfies Record<string, Both>;
type Tab = keyof typeof TABS;

export function Workspace({ hub }: { hub: string }) {
  const say = useSay();
  const words = useRef(say);
  words.current = say;
  const language = useLanguage();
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
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [armed, setArmed] = useState<Species | null>(null);
  const [walk, setWalk] = useState<{ photo: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [start, setStart] = useState<MapStart | null>(null);
  const card = useMemo(() => plain && (project ? withUser(plain, project) : plain), [plain, project?.zoneSymbol, project?.withoutReadLines, project?.assumptions]);
  const current = useRef("");
  const wanted = useRef("");
  const framed = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<{ id: string; patch: ProjectPatch; timer: ReturnType<typeof setTimeout> } | null>(null);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  /** The version of each plot that this window last saw saved. */
  const versions = useRef(new Map<string, string>());
  /** The plot whose newer state is being loaded. What is changed until then would write over it. */
  const outdated = useRef("");
  const reload = useRef<(id: string) => Promise<void>>(async () => {});
  const drop = (id: string) => {
    if (pending.current?.id !== id) return false;
    clearTimeout(pending.current.timer);
    pending.current = null;
    return true;
  };
  const flush = useCallback(() => {
    const p = pending.current;
    if (p) {
      clearTimeout(p.timer);
      pending.current = null;
      queue.current = queue.current.then(() => api.save(p.id, p.patch, versions.current.get(p.id) ?? "")).then((saved) => { versions.current.set(p.id, saved.version ?? ""); }, (e: unknown) => {
        if (!(e instanceof Refused) || e.status !== 412 || current.current !== p.id) return fail(e);
        drop(p.id);
        if (outdated.current === p.id) return;
        if (wanted.current !== p.id) return fail(e);
        outdated.current = p.id;
        void reload.current(p.id).then(() => { outdated.current = ""; fail(e); });
      });
    }
    return queue.current;
  }, []);

  /** Shows a change at once and stores it shortly after, so that dragging does not send a request per pixel. */
  const save = useCallback((patch: ProjectPatch) => {
    const id = current.current;
    if (outdated.current === id) return;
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
      setArmed(null);
      setWalk(null);
      setNotice("");
    }
    try {
      await flush();
      const data = await api.parcel(id, refresh);
      if (wanted.current !== id) return;
      current.current = id;
      setCard(data.card);
      setMap(false);
      if (!framed.current) history.replaceState(null, "", `?parcel=${encodeURIComponent(id)}`);
      const newer = versions.current.has(id) && versions.current.get(id) !== (data.project.version ?? "");
      const lost = newer && drop(id);
      versions.current.set(id, data.project.version ?? "");
      setProject(pending.current?.id === id ? ({ ...data.project, ...pending.current.patch } as Project) : data.project);
      if (stay || framed.current) {
        const { variants, zoning } = data.project;
        if (variants.length) setTab("layout");
        else if (zoning && !zoning.confirmed) setTab("plan");
      }
      if (data.stale) setError(data.stale);
      if (lost) setError(words.current("Projekt zmienił się w międzyczasie. Pokazuję aktualny, a ostatnia zmiana stąd nie została zapisana.", "The project was changed meanwhile. This is the present one, and the last change from here was not saved."));
    } catch (e) {
      if (wanted.current === id) fail(e);
    } finally {
      if (wanted.current === id) setBusy(null);
    }
  }, [flush]);
  reload.current = (id) => open(id, false, true);

  useEffect(() => {
    api.state().then((s) => {
      showSpecies(s.species);
      setApp(s);
      const query = new URLSearchParams(location.search);
      framed.current = query.get("embed") === "1";
      const first = query.get("parcel");
      if (first) return void open(first);
      const at = query.get("at")?.split(",").map(Number);
      setStart(at?.length === 3 && at.every(Number.isFinite) ? { at: [at[0]!, at[1]!], zoom: at[2]! } : { at: null, zoom: 6 });
    }).catch(fail);
  }, [open]);

  const host = useHost(hub, card ? { parcel: card.id, variant: active } : null);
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
      versions.current.set(id, next.version ?? "");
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
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(timer);
  }, [notice]);
  const inHand = useRef(armed);
  inHand.current = armed;
  const loaded = app !== null;
  useEffect(() => {
    if (!loaded) return;
    let open = true;
    const look = () => void api.species().then(({ species }) => {
      if (!open) return;
      showSpecies(species);
      setApp((a) => a && (JSON.stringify(a.species) === JSON.stringify(species) ? a : { ...a, species }));
      const held = inHand.current;
      const now = held && species.find((s) => s.id === held.id);
      if (!held) return;
      if (now && !now.hidden) return JSON.stringify(now) === JSON.stringify(held) ? undefined : setArmed(now);
      setArmed(null);
      setNotice(words.current(`Administrator właśnie ukrył gatunek „${held.name.pl}”. Wybierz inny.`, `An admin has just hidden the species “${held.name.en}”. Choose another one.`));
    }).catch(() => {});
    window.addEventListener("focus", look);
    if (armed) look();
    const timer = armed ? setInterval(look, LOOK_AGAIN_MS) : undefined;
    return () => { open = false; window.removeEventListener("focus", look); clearInterval(timer); };
  }, [loaded, armed?.id]);
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  const choose = (id: string) => { if (card || !host.pick(id)) void open(id); };
  if (app && start && !card) return (
    <main className={host.framed ? "workspace framed" : "workspace"}>
      {!host.framed && <header className="top"><h1>{say("Wybierz działkę", "Choose a plot")}</h1><p>{say("Dowolną w Polsce. Agent zmierzy ją, sprawdzi plan i ułoży na niej dom, usługi albo ogród.", "Any plot in Poland. The agent measures it, checks the plan and lays out a house, services or a garden on it.")}</p><LanguageSwitch className="language" /><a href={app.account.url}>{app.account.name}</a></header>}
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>{say("Ukryj", "Hide")}</button></p>}
      <MapPicker start={start} busy={busy !== null || host.busy} parcels={host.framed ? [] : app.parcels} onPick={choose} />
    </main>
  );
  if (!app || !card || !project) return <main className="loading">{error ? <p className="error" role="alert">{error}</p> : <p>{say("Wczytuję działkę…", "Loading the plot…")}</p>}</main>;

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
  const plant = (species: Species, at: Point) => {
    if (busy || host.busy || !variant) return;
    const next = plantAt(card, variant.layout.elements, species, at);
    if ("problem" in next) return setNotice(next.problem);
    edit(() => next.elements);
    setSelected(next.id);
    setArmed(null);
    setTab("layout");
    setNotice(say(`Posadzono: ${species.name.pl}, ${next.count} szt.`, `Planted: ${species.name.en}, ${next.count} pcs.`));
  };
  const count = (id: string, plant: number, by: number) => {
    const next = changeCount(elements, id, plant, by);
    setNotice(next ? "" : say("Rabata jest pełna, więcej roślin się nie zmieści.", "The bed is full, no more plants fit in it."));
    if (next) edit(() => next);
  };
  onKey.current = (e) => {
    if (e.key === "Escape" && armed) return setArmed(null);
    if (walk) return;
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
  const askToReplace = (go: () => void) => (project.variants.length ? setReplacing(() => go) : go());
  const allowed = app.skills.filter((s) => zoneAllows(card, s.rules.zones));
  const confirmed = Boolean(project.zoning?.confirmed);

  return (
    <main className={host.framed ? "workspace framed" : "workspace"}>
      {host.busy && <p className="working" role="status">{say("Agent pracuje nad tą działką w czacie. Edycja wróci, gdy skończy.", "The agent is working on this plot in the chat. You can edit again when it finishes.")}</p>}
      {!host.framed && <header className="top">
        <h1>{say("Karta działki", "Plot card")}</h1>
        <p><strong>{card.id}</strong> <small>{[card.region, card.commune].filter(Boolean).join(", ")}</small></p>
        <button type="button" onClick={() => setMap(true)}>{say("Zmień działkę", "Change the plot")}</button>
        <span className={app.model.ready && !app.model.fake ? "model" : "model off"}>{app.model.fake ? say("Model testowy: zapisane odpowiedzi", "Test model: saved answers") : app.model.ready ? app.model.name : say("Model niedostępny", "Model not available")}</span>
        <LanguageSwitch className="language" />
        <a href={app.account.url}>{app.account.name}</a>
      </header>}
      {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>{say("Ukryj", "Hide")}</button></p>}
      <div className="columns" inert={host.busy}>
        <Drawing key={card.id} garden={garden} card={card} elements={elements} moment={moment} armed={armed} notice={notice} onMoment={setMoment} onPlant={(id, at) => { const species = speciesById(id); if (species) plant(species, at); }} onOpen3D={(photo) => { setArmed(null); setWalk({ photo }); }} failing={marked("fail")} verify={marked("verify")} selected={selected} access={project.assumptions.access} picking={picking} zones={skill?.rules.zones}
          onSelect={(id) => { setSelected(id); if (id) setTab("layout"); }} onMove={move}
          onPick={(p) => { save({ assumptions: { access: [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100] } }); setPicking(false); }} />
        <aside className="panel" aria-busy={busy !== null}>
          <nav role="tablist" aria-label={say("Kroki", "Steps")}>
            {(Object.keys(TABS) as Tab[]).map((id) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{TABS[id][language]}</button>)}
          </nav>
          <div className="content" key={card.id}>
            {tab === "card" && <CardTab card={card} tasks={project.tasks} busy={busy !== null} onRefresh={() => void open(card.id, true)} onTask={addTask} />}
            {tab === "plan" && <PlanTab card={card} zoneSymbol={project.zoneSymbol ?? ""} onZone={(zoneSymbol) => save({ zoneSymbol })} withLines={!project.withoutReadLines} onLines={(on) => save({ withoutReadLines: !on })} zoning={project.zoning} buildingType={project.brief.buildingType} canRead={app.model.ready} message={app.model.message} busy={busy === "zoning"}
              onRead={() => void work("zoning", async (id) => {
                const next = await api.zoning(id, project.zoning !== null);
                if (card.localPlan?.zoneByUser) {
                  const { card: read } = await api.parcel(id);
                  if (current.current === id) setCard(read);
                }
                return next;
              })} onChange={(zoning) => save({ zoning })}
              onManual={() => save({ zoning: { origin: "manual", quotes: [], conditions: [], allowedBuildings: [], values: EMPTY_VALUES, confirmed: false } })} />}
            {tab === "intent" && (
              <>
                <section>
                  <h2>{say("Co ma powstać", "What to build")}</h2>
                  <label htmlFor="type">{say("Typ zabudowy", "Type of building")}</label>
                  <input id="type" maxLength={200} value={project.brief.buildingType} placeholder={say("np. dom jednorodzinny, sklep, ogród", "e.g. a detached house, a shop, a garden")} onChange={(e) => save({ brief: { ...project.brief, buildingType: e.target.value } })} />
                  <label htmlFor="floor">{say("Minimalna powierzchnia kondygnacji (m²)", "Minimum floor area (m²)")}</label>
                  <input id="floor" type="number" min={1} value={project.brief.minArea ?? ""} onChange={(e) => save({ brief: { ...project.brief, minArea: Number(e.target.value) > 0 ? Number(e.target.value) : null } })} />
                  <label htmlFor="wishes">{say("Wymagania własnymi słowami", "Requirements in your own words")}</label>
                  <textarea id="wishes" rows={3} maxLength={1500} value={project.brief.wishes} onChange={(e) => save({ brief: { ...project.brief, wishes: e.target.value } })} />
                </section>
                <section>
                  <h2>{garden ? say("Wjazd dla auta", "Entrance for a car") : say("Zjazd z drogi", "Access from the road")}</h2>
                  <p>{project.assumptions.access ? say("Miejsce zjazdu to Twoje założenie. Na rysunku oznacza je czerwony punkt.", "The access point is your assumption. A red dot marks it on the drawing.") : garden ? say("Nie wskazano. Agent odczyta wjazd ze zdjęcia.", "Not marked. The agent will read the entrance from the photo.") : say("Nie wskazano. Agent wybierze miejsce przy granicy z drogą.", "Not marked. The agent will choose a place on the boundary with the road.")}</p>
                  <div className="row">
                    <button type="button" aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? say("Kliknij granicę na rysunku…", "Click the boundary on the drawing…") : say("Wskaż na rysunku", "Point on the drawing")}</button>
                    {project.assumptions.access && <><button type="button" onClick={() => save({ assumptions: { access: null } })}>{say("Usuń", "Remove")}</button><button type="button" onClick={() => addTask("Sprawdź: zjazd w założonym miejscu", "Zjazd na działkę")}>{say("Dodaj zadanie", "Add a task")}</button></>}
                  </div>
                </section>
                <section>
                  <h2>Skill</h2>
                  {allowed.length ? (
                    <>
                      <div className="row"><button type="button" disabled={busy !== null} onClick={() => void work("suggest", api.suggest)}>{busy === "suggest" ? say("Wybieram…", "Choosing…") : say("Zaproponuj na podstawie opisu", "Suggest from the description")}</button></div>
                      {app.skills.map((s) => {
                        const fits = allowed.includes(s);
                        return <label key={s.id} className={`skill ${fits ? "" : "off"}`}><input type="radio" name="skill" checked={project.skillId === s.id} disabled={!fits || busy !== null} onChange={() => askToReplace(() => save({ skillId: s.id, skillReason: say("Wybór użytkownika.", "Chosen by the user."), variants: [] }))} /><span><strong>{skillTitle(s)}</strong><small>{fits ? skillDescription(s) : say("Strefa nie dopuszcza tej zabudowy.", "The zone does not allow this building.")}</small></span></label>;
                      })}
                      {project.skillReason && <p><small>{project.skillReason}</small></p>}
                      {skill && <details><summary>{say("Treść skilla:", "Text of the skill (in Polish):")} {skillTitle(skill)}</summary><pre lang="pl">{skill.guidance}</pre><pre>{JSON.stringify(skill.rules.rules, null, 1)}</pre></details>}
                    </>
                  ) : <p className="warn">{say("Żaden skill nie pasuje do strefy", "No skill fits zone")} {card.localPlan?.zone || card.generalPlan?.zone}.</p>}
                </section>
                <section>
                  {!confirmed && !garden && <p className="warn">{say("Najpierw zatwierdź parametry w zakładce „Plan”.", "First confirm the parameters in the “Plan” tab.")}</p>}
                  {!app.model.ready && <p className="warn">{app.model.message}</p>}
                  <button type="button" className="primary" disabled={busy !== null || (!confirmed && !garden) || !skill || !allowed.includes(skill) || !app.model.ready} onClick={() => askToReplace(() => void generate())}>{garden ? (busy === "layouts" ? say("Projektuję dwa ogrody…", "Designing two gardens…") : say("Zaprojektuj dwa warianty ogrodu", "Design two garden variants")) : busy === "layouts" ? say("Układam dwa warianty…", "Laying out two variants…") : say("Ułóż dwa warianty", "Lay out two variants")}</button>
                  {garden && <p><small>{say("Projekt powstaje na podstawie zdjęcia lotniczego i zajmuje zwykle 2–4 minuty. Zdjęcie działki trafia do modelu.", "The design is made from the aerial photo and usually takes 2–4 minutes. The photo of the plot goes to the model.")}</small></p>}
                </section>
              </>
            )}
            {tab === "layout" && <LayoutTab garden={garden} skills={app.skills} project={project} checks={checks} active={active} selected={elements.find((e) => e.id === selected) ?? null} busy={busy !== null} ready={app.model.ready}
              onActive={(i) => { setActive(i); setSelected(null); }} onSelect={(id) => setSelected(id || null)} moment={moment} armed={armed} card={card} onArm={(s) => { setNotice(""); setArmed(s); }} onPlant={(s, bed) => plant(s, insideOf(bed))} onCount={count}
              onMove={move} onRemove={remove} onDownload={(kind) => void flush().then(() => api.download(card.id, active, kind)).catch(fail)} onUndo={(id) => edit((all, v) => undoEdit(v.base ?? all, all, id))} onTask={addTask}
              onRevise={(request) => work("revise", (id) => api.revise(id, active, request))} />}
            {tab === "decision" && <DecisionTab project={project} team={app.team} onDecision={(decision) => save({ decision })} onTasks={(tasks) => save({ tasks })} />}
          </div>
        </aside>
      </div>
      {walk && variant && <Walk card={card} elements={variant.layout.elements} variant={active} moment={moment ?? START} pictures={app.pictures} photo={walk.photo} onMoment={setMoment} onFlush={flush} onClose={() => setWalk(null)} />}
      {map && (
        <Dialog title={say("Zmień działkę", "Change the plot")} onClose={() => setMap(false)}>
          <MapPicker start={{ at: null, zoom: 6 }} card={card} busy={busy !== null} parcels={app.parcels} onPick={choose} />
        </Dialog>
      )}
      {replacing && <Replace edited={project.variants.some((v) => v.edited)} onReplace={replacing} onClose={() => setReplacing(null)} />}
    </main>
  );
}

function Replace({ edited, onReplace, onClose }: { edited: boolean; onReplace: () => void; onClose: () => void }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  const title = say("Zastąpić obecne warianty?", "Replace the present variants?");
  return (
    <dialog ref={box} className="ask-dialog" aria-label={title} onClose={onClose}>
      <p><strong>{title}</strong></p>
      <p>{edited ? say("Są w nich Twoje ręczne zmiany. Znikną razem z wariantami i nie da się tego cofnąć.", "They hold changes that you made by hand. These go with the variants, and this cannot be undone.") : say("Obecne warianty znikną i nie da się tego cofnąć.", "The present variants will be gone, and this cannot be undone.")} {say("Jeśli chcesz je zachować, najpierw je wyeksportuj.", "To keep them, export them first.")}</p>
      <div className="row">
        <button type="button" autoFocus onClick={() => box.current?.close()}>{say("Zostaw obecne", "Keep the present ones")}</button>
        <button type="button" className="primary" onClick={() => { box.current?.close(); onReplace(); }}>{say("Zastąp", "Replace")}</button>
      </div>
    </dialog>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="map-dialog" aria-label={title} onClose={onClose}>
      <header><p><strong>{title}</strong></p><button type="button" onClick={() => box.current?.close()}>{say("Zamknij", "Close")}</button></header>
      {children}
    </dialog>
  );
}
