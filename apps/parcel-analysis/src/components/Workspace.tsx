import { useSay } from "language/react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useUnsaved } from "ui/react";
import { EMPTY_VALUES, limitsNow, mainArea, movedLimits } from "@/lib/agent/zoning";
import { alike } from "@/lib/alike";
import { askedStep, askedVariant, type Step } from "@/lib/asked";
import { emptyGarden } from "@/lib/garden/handmade";
import { variantName } from "@/lib/names";
import { zoneAllows } from "@/lib/rules/check";
import type { Project, ProjectPatch } from "@/lib/project";
import { tellOfChange } from "@/lib/projectChanges";
import { planAreas } from "@/lib/zoneAreas";
import { siteTitle } from "@/lib/site";
import { plotNumbers } from "@/lib/parcelId";
import { api, num } from "./api";
import { BriefTab } from "./BriefTab";
import { CardTab } from "./CardTab";
import { DecisionTab } from "./DecisionTab";
import { Design } from "./Design";
import { MapDialog, Replace } from "./Dialogs";
import { MapPicker } from "./MapPicker";
import { PlanTab } from "./PlanTab";
import { SitePlots } from "./SitePlots";
import { Steps } from "./Steps";
import { TopBar } from "./TopBar";
import { countOf, useChecks } from "./useChecks";
import type { Host, View } from "./useHost";
import { useProject } from "./useProject";
import { useReload } from "./useReload";
import { useSite } from "./useSite";
import { useVariant } from "./useVariant";

interface Props {
  host: Host;
  /** The editor is a page of the app in the hub, which has its address. Another `turn` asks for the step and the variant of `view`. */
  app?: { view: View; turn: number; onMoved: (view: View) => void; mayLeave: RefObject<() => Promise<boolean>> };
}

export function Workspace({ host, app: inApp }: Props) {
  const say = useSay();
  const [step, setStep] = useState<Step>("card");
  const [active, setActive] = useState(0);
  const [comparing, setComparing] = useState(false);
  const [picking, setPicking] = useState<{ byKey: boolean } | null>(null);
  const [map, setMap] = useState<"other" | "site" | null>(null);
  const [replacing, setReplacing] = useState<{ then: () => void; maybe: boolean } | null>(null);
  /** Another number is another visit to a plot, which starts with nothing chosen. */
  const [visit, setVisit] = useState(0);
  const forget = useRef(() => {});
  /** A link names a variant and a step for the first plot. Later the person is the one who chooses. Kept here, because the address of the page changes before the plot is there. */
  const [search] = useState(() => inApp && `?${new URLSearchParams({ embed: "app", ...inApp.view })}`);
  const asked = useRef<string | null>(search ?? (typeof location === "undefined" ? "" : location.search));
  /** The person has just chosen the plot for a project, which is more than looking at it. */
  const begins = useRef(false);

  const plot = useProject({
    onLeave: () => { setStep("card"); setComparing(false); setPicking(null); setVisit((v) => v + 1); setActive(0); },
    onLoaded: ({ variants: made, zoning, version }: Project, kept, before) => {
      if (begins.current && !version) plot.save({ name: "" });
      begins.current = false;
      setMap(null);
      const newVariants = !before || !alike(before.variants, made);
      if (newVariants) forget.current();
      if (active >= made.length) setActive(0);
      const link = asked.current;
      asked.current = null;
      if (link !== null) setActive(askedVariant(link, made.length));
      const named = link !== null && askedStep(link, made.length);
      if (named) return setStep(named);
      if (!kept) return;
      if (made.length) { if (newVariants) setStep("design"); }
      else if (zoning && !zoning.confirmed && !alike(before?.zoning, zoning)) setStep("plan");
    },
    onSaved: () => { host.changed(); tellOfChange(); },
  }, search);
  const { app, card, busy, error, setError, unsaved, save } = plot;
  const project = useMemo(() => plot.project && card && { ...plot.project, zoning: limitsNow(plot.project.zoning, card) }, [plot.project, card]);
  const numbers = card && plotNumbers(card.plots.map((p) => p.id));
  const title = project && numbers && (project.name?.trim() || (numbers.length > 1 ? say(`Działki ${numbers.join(", ")}`, `Plots ${numbers.join(", ")}`) : say(`Działka ${numbers[0]}`, `Plot ${numbers[0]}`)));
  const parcel = card?.id;
  const hasVariants = !!project?.variants.length;
  useEffect(() => host.opened(parcel ? { parcel, variant: active, ...(inApp && title && { title }) } : null), [parcel, active, title]);
  useEffect(() => { if (parcel) inApp?.onMoved({ parcel, ...(hasVariants && { variant: String(active) }), step }); }, [parcel, hasVariants, active, step]);
  const go = (next: Step) => {
    setStep(next);
    setComparing(false);
    setPicking(null);
  };
  const turned = useRef(inApp?.turn);
  useEffect(() => {
    if (!inApp || inApp.turn === turned.current) return;
    turned.current = inApp.turn;
    const count = plot.project?.variants.length ?? 0;
    const wanted = new URLSearchParams(inApp.view).toString();
    setActive(askedVariant(wanted, count));
    const named = askedStep(wanted, count);
    if (named) go(named);
  }, [inApp?.turn]);
  useEffect(() => {
    if (!inApp) return;
    inApp.mayLeave.current = async () => {
      // The hub has asked already about what it knows to be unsaved.
      if (unsaved) { plot.forget(); return true; }
      return plot.saved().then(() => true, () => false);
    };
    return () => { inApp.mayLeave.current = async () => true; };
  });
  useReload(host.version, () => { const id = plot.isOpen(); if (id) void plot.open(id, false, true); });
  const variants = useVariant({ card, project, active, setActive, locked: busy === "layouts" || busy === "revise" || host.busy, save });
  forget.current = variants.forget;
  const { skill, garden, checks, checkOf } = useChecks(app, card, project);

  useUnsaved(!!unsaved);
  const notSaved = unsaved && <p className="error" role="alert">{say("Ostatnie zmiany nie są zapisane.", "The last changes are not saved.")} {unsaved} <button type="button" className="s" onClick={() => void plot.flush()}>{say("Zapisz teraz", "Save now")}</button></p>;
  const problem = error && <p className="error" role="alert">{error} <button type="button" className="s" onClick={() => setError("")}>{say("Ukryj", "Hide")}</button></p>;
  const site = useSite(plot);
  const opened = () => { setMap(null); setVisit((v) => v + 1); };
  const choose = (plots: string[]) => {
    const main = plots[0]!;
    const show = () => { if (!card && host.pick(main)) return; begins.current = !!inApp; void plot.open(main); };
    if (map === "site") void site.change(plots, false, opened);
    else if (plots.length === 1) show();
    else void site.change(plots, false, show, true);
  };
  const frame = host.framed ? "workspace framed" : "workspace";
  if (app && plot.start && !card) return (
    <main className={frame}>
      {!host.framed && <TopBar app={app} title={say("Wybierz działkę", "Choose a plot")}>{say("Dowolną w Polsce. Agent zmierzy ją, sprawdzi plan i ułoży na niej dom, usługi albo ogród.", "Any plot in Poland. The agent measures it, checks the plan and lays out a house, services or a garden on it.")}</TopBar>}
      {problem}
      <MapPicker start={plot.start} busy={busy !== null || (host.busy && !inApp)} parcels={host.framed ? [] : app.parcels} onPick={choose} />
      {site.dialog}
    </main>
  );
  if (!app || !card || !project) return <main className="loading">{error ? <p className="error" role="alert">{error}</p> : <p>{say("Wczytuję działkę…", "Loading the plot…")}</p>}</main>;

  const addTask = (title: string, about: string) => {
    if (!project.tasks.some((t) => t.about === about && !t.done)) save({ tasks: [...project.tasks, { id: crypto.randomUUID(), title, about, step, person: app.team[0] ?? "", due: "", done: false, result: "" }] });
    go("decision");
  };
  const generate = async () => {
    if (!await plot.work("layouts", api.layouts)) return;
    variants.forget();
    setActive(0);
    setVisit((v) => v + 1);
    setStep("design");
    setPicking(null);
    setComparing(true);
  };
  const revise = async (request: string) => {
    const before = project.variants[active]!;
    const made = await plot.work("revise", (id) => api.revise(id, active, request));
    if (made && plot.isOpen() === card.id) variants.corrected(active, before);
    return made;
  };
  const askToReplace = (then: () => void, maybe = false) => (project.variants.length ? setReplacing({ then, maybe }) : then());
  /** On a site another symbol can also change which zone is the main one, and so which limits were confirmed. */
  const saveSymbol = (patch: Partial<Pick<ProjectPatch, "zoneSymbol" | "zoneSymbols">>) => {
    const { zoning } = project;
    const own = zoning && { ...zoning, area: zoning.area ?? mainArea(card) };
    save({ ...patch, ...(own && (card.plots.length > 1 ? { zoning: movedLimits(own, mainArea(card), planAreas(plot.withPatch(patch)!)) } : !zoning.area && { zoning: own })) });
  };
  const gardenSkill = app.skills.find((s) => s.rules.use === "garden" && zoneAllows(card, s.rules.zones));
  const byHand = gardenSkill && (() => askToReplace(() => {
    save({ skillId: gardenSkill.id, skillReason: say("Wybór użytkownika.", "Chosen by the user."), variants: [emptyGarden()] });
    variants.forget();
    setActive(0);
    setVisit((v) => v + 1);
    go("design");
  }));
  const check = checks[active];
  const side = {
    card: <CardTab card={card} name={project.name ?? ""} onName={(name) => save({ name })} tasks={project.tasks} busy={busy !== null} site={<SitePlots card={card} within={plot.within} onOpen={(id) => void plot.open(id)} locked={busy !== null || host.busy} working={busy === "site"} onChange={(plots) => void site.change(plots, card.plots.length === 1, opened)} onMap={() => setMap("site")} />} onRefresh={() => void plot.open(card.id, true)} onTask={addTask} onNext={() => go("plan")} />,
    plan: <PlanTab card={card} zoneSymbol={project.zoneSymbol ?? ""} onZone={(zoneSymbol) => saveSymbol({ zoneSymbol })} zoneSymbols={project.zoneSymbols ?? {}} onZones={(zoneSymbols) => saveSymbol({ zoneSymbols })} withLines={!project.withoutReadLines} onLines={(on) => save({ withoutReadLines: !on })} zoning={project.zoning} buildingType={project.brief.buildingType} canRead={app.model.ready} message={app.model.message} busy={busy === "zoning"}
      onRead={() => void plot.readZoning()} onChange={(zoning) => save({ zoning: { ...zoning, area: mainArea(card) } })} onNext={() => go("brief")}
      onManual={() => save({ zoning: { origin: "manual", quotes: [], conditions: [], allowedBuildings: [], values: EMPTY_VALUES, area: mainArea(card), confirmed: false } })} />,
    brief: <BriefTab app={app} card={card} project={project} skill={skill} busy={busy} picking={picking !== null} onSave={save} onPicking={(on, byKey) => setPicking(on ? { byKey } : null)} onTask={addTask}
      onSkill={(s) => askToReplace(() => save({ skillId: s.id, skillReason: say("Wybór użytkownika.", "Chosen by the user."), variants: [] }))} onSuggest={() => askToReplace(() => void plot.work("suggest", api.suggest), true)} onDesign={() => askToReplace(() => void generate())} onByHand={byHand} />,
    design: check ? null : (
      <div className="content">
        <h2>{say("Nie ma jeszcze projektu", "There is no design yet")}</h2>
        <p>{say("Opisz, co ma powstać, a agent ułoży dwa warianty.", "Describe what to build, and the agent will lay out two variants.")}</p>
        <button type="button" className="main" onClick={() => go("brief")}>{say("Przejdź do zamierzenia", "Go to the brief")}</button>
        {byHand && <button type="button" disabled={busy !== null} onClick={byHand}>{say("Ułóż ogród ręcznie", "Lay out a garden by hand")}</button>}
      </div>
    ),
    decision: <DecisionTab project={project} team={app.team} variant={check && variants.variant ? { name: variantName(variants.variant.layout.name, app.skills), broken: countOf(check, "fail"), toCheck: countOf(check, "verify") } : null} onDecision={(decision) => save({ decision: { ...decision, ...(variants.variant && { variant: variants.variant.layout.name }), ...(project.plots && { plots: project.plots }) } })} onTasks={(tasks) => save({ tasks })} />,
  }[step];

  return (
    <main className={frame}>
      {host.busy && <p className="working" role="status">{say("Agent pracuje w rozmowie. Edycja wróci, gdy skończy.", "The agent is working in a conversation. Editing comes back when it ends.")}</p>}
      {!host.framed && <TopBar app={app} title={project.name?.trim() || siteTitle(card.plots.map((p) => p.id))}>{[project.name?.trim() && siteTitle(card.plots.map((p) => p.id)), card.region, card.commune, `${num(card.measurements.area, 0)} m²`].filter(Boolean).join(", ")}</TopBar>}
      {inApp && <header className="plot-name"><h1>{title}</h1><p>{[project.name?.trim() && siteTitle(card.plots.map((p) => p.id)), card.commune, `${num(card.measurements.area, 0)} m²`].filter(Boolean).join(", ")}</p></header>}
      <Steps step={step} onStep={go} onOther={host.framed ? undefined : () => setMap("other")}
        done={{ card: true, plan: Boolean(project.zoning?.confirmed), brief: project.variants.length > 0, design: project.variants.length > 0, decision: project.decision !== null }} />
      {notSaved}
      {problem}
      <Design key={`${card.id}-${visit}`} plot={{ ...plot, app, card, project }} variants={variants} checks={checks} checkOf={checkOf} skill={skill} garden={garden} step={step} host={host} side={side}
        comparing={comparing} onComparing={setComparing} picking={picking} onPicked={(access) => { if (access) save({ assumptions: { access } }); setPicking(null); }} onStep={go} onTask={addTask} onRevise={revise} />
      {map && <MapDialog site={map === "site"} onClose={() => setMap(null)}>{problem}<MapPicker start={{ at: null, zoom: 6 }} card={card} site={map === "site"} busy={busy !== null || host.busy} parcels={map === "site" ? [] : app.parcels} onPick={choose} /></MapDialog>}
      {site.dialog}
      {replacing && <Replace edited={project.variants.some((v) => v.edited)} maybe={replacing.maybe} onReplace={replacing.then} onClose={() => setReplacing(null)} />}
    </main>
  );
}
