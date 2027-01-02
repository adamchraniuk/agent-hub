import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Both, inSpoken, say } from "language";
import { fakeCall } from "@/testing/fakeModel";
import { type Command, MEANING, readCommand } from "../agent/command";
import { readDrawing } from "../agent/drawing";
import { skilled } from "agent-models/skills";
import { LayoutRefused, runLayout, suggestSkill } from "../agent/layout";
import { DEFAULT_MODEL, type ModelCall, ModelUnavailable, type Purpose, resolveCall } from "../agent/model";
import type { FilePlace } from "../agent/document";
import { readPlace } from "../agent/place";
import { extractZoning, gardenZoning, limitsNow, mainArea, movedLimits, zoningFromGeneralPlan } from "../agent/zoning";
import { mainPlan, withUser } from "../card";
import { factsOf } from "../chat/facts";
import { plantFacts } from "../chat/plantFacts";
import { DEMO_PARCELS, fixtureName, resolutionName } from "../demo";
import { editsSince, flattened, takenBack } from "../edits";
import type { Note } from "../flow/trace";
import { areaOf, bounds, subtract } from "../geo/polygon";
import { named, variantName } from "../names";
import { findExact, findFromFile, findQuery, type Located, locateExact, locateQuery, locateTyped } from "../locate";
import { placeOfFile } from "./messageFiles";
import { emptyProject, type Project, type ProjectPatch, savable } from "../project";
import { shapeOf } from "../rules/check";
import { joinSources, MAX_PLOTS, plotsOf, SiteRefused } from "../site";
import { loadSkills } from "../skills";
import { planAreas, zoneName, zoningOf } from "../zoneAreas";
import { inBialystok, PARCEL_ID, withoutParcels } from "../parcelId";
import { fetchParcel } from "../sources/fetchParcel";
import { fetchOrthophoto, isBlank, isJpeg } from "../sources/orthophoto";
import { cutDrawing, type DrawingCut, VIEWS } from "../sources/planDrawing";
import { readResolution } from "../sources/resolution";
import { ParcelNotFound } from "../sources/uldk";
import type { LayoutElement, ParcelCard, ParcelSources, PlanReading, Zoning } from "../types";
import { cardFrom, partOf, type SavedPlot, siteName } from "./cards";
import { writeWhole } from "./files";
import { asTask, inTurn, shared, type Size } from "./gate";
import { countFetch } from "./limits";
import { owner } from "./owner";
import { store, withCatalogue } from "./store";

const LOCAL = join(process.cwd(), ".local");
const CACHE = join(LOCAL, "cache");
const FIXTURES = join(process.cwd(), "fixtures");

const text = async (path: string): Promise<string | null> => (existsSync(path) ? readFile(path, "utf8") : null);
const json = async <T>(path: string): Promise<T | null> => {
  const saved = await text(path);
  return saved === null ? null : (JSON.parse(saved) as T);
};
/** Where the data of a plot is, the newer place first. */
const dataFiles = (id: string) => [join(CACHE, `${fixtureName(id)}.json`), join(FIXTURES, "parcels", `${fixtureName(id)}.json`)] as const;
/** Without it anybody could fill the database with projects of plots that do not exist. */
export function requireOpened(id: string): void {
  requireParcelId(id);
  if (!dataFiles(id).some(existsSync)) throw new ParcelNotFound(say("Najpierw ją otwórz.", "Open it first."));
}

/** The plots in .local are the private ones of the computer's owner. */
export async function listParcels(admin: boolean): Promise<{ id: string; title: string; private: boolean }[]> {
  const own = !admin ? [] : (await json<{ id: string; title: string }[]>(join(LOCAL, "private-parcels.json"))) ?? [];
  return [...DEMO_PARCELS.map(({ id, title }) => ({ id, title: inSpoken(title), private: false })), ...own.map((p) => ({ ...p, private: true }))];
}

export function requireParcelId(id: string): void {
  if (!PARCEL_ID.test(id)) throw new ParcelNotFound(say("Podaj pełny identyfikator działki, np. 326201_1.4119.16/9.", "Give the full id of the plot, such as 326201_1.4119.16/9."));
}

export async function savedPlot(id: string): Promise<SavedPlot | null> {
  const [cached, fixed] = dataFiles(id);
  const reading = (await text(join(CACHE, `${fixtureName(id)}.plan.json`))) ?? (await text(join(FIXTURES, "parcels", `${fixtureName(id)}.plan.json`)));
  const live = await text(cached);
  if (live) return { data: live, fromFixture: false, reading };
  const fixture = await text(fixed);
  return fixture ? { data: fixture, fromFixture: true, reading } : null;
}

type Loaded = SavedPlot & { stale: string | null };

/** The data of one plot. One that was never opened is fetched. */
async function loadPlot(id: string, refresh = false): Promise<Loaded> {
  requireParcelId(id);
  const [cached] = dataFiles(id);
  const before = await savedPlot(id);
  if (before && !refresh) return { ...before, stale: null };
  try {
    countFetch(owner());
    const data = await shared(`parcel ${id}`, async () => {
      const justSaved = before ? null : await text(cached);
      if (justSaved) return justSaved;
      const fetched = JSON.stringify(await fetchParcel(id));
      if (!before) await writeWhole(cached, fetched);
      return fetched;
    });
    const fetched = { data, fromFixture: false, reading: before?.reading ?? null };
    if (before && cardFrom(fetched).failed.length > cardFrom(before).failed.length)
      return { ...before, stale: say("Nie odświeżono: ", "Not refreshed: ") + (JSON.parse(data) as ParcelSources).failures.map((f) => named(f.message)).join("; ") };
    if (before) await writeWhole(cached, data);
    return { ...fetched, stale: null };
  } catch (error) {
    if (error instanceof ParcelNotFound || !before) throw error;
    return { ...before, stale: say(`Nie odświeżono: ${error instanceof Error ? error.message : String(error)}`, `Not refreshed: ${error instanceof Error ? error.message : String(error)}`) };
  }
}

/** One after another, because every new plot asks the public services about fifteen times. */
async function loadPlots(ids: string[], refresh = false): Promise<Loaded[]> {
  const plots: Loaded[] = [];
  for (const id of ids) {
    try {
      plots.push(await loadPlot(id, refresh));
    } catch (error) {
      const saved = error instanceof ParcelNotFound && ids.length > 1 ? await savedPlot(id) : null;
      if (!saved) throw error;
      plots.push({ ...saved, stale: say(`Rejestr nie ma już działki ${id}. Zostaje jej zapisany obrys.`, `The register has plot ${id} no more. Its saved outline stays.`) });
    }
  }
  return plots;
}

/** The card of one plot alone, without what a person typed. */
const plotCard = async (id: string): Promise<ParcelCard> => cardFrom(await loadPlot(id));

export async function loadCard(id: string, refresh = false): Promise<{ card: ParcelCard; stale: string | null }> {
  requireParcelId(id);
  const known = await loadProject(id);
  const ids = plotsOf(known);
  const alone = (error: Error) => say(`Terenu nie da się już złożyć, więc widać samą główną działkę. ${error.message}`, `The site cannot be put together any more, so only the main plot is shown. ${error.message}`);
  const plots = await loadPlots(ids, refresh).catch(async (error: unknown) => {
    if (!(error instanceof ParcelNotFound) || ids.length === 1) throw error;
    const [main] = await loadPlots([id], refresh);
    return [{ ...main!, stale: alone(error) }];
  });
  const stale = [...new Set(plots.flatMap((p) => p.stale ?? []))].join(" ") || null;
  try {
    return { card: withUser(cardFrom(...plots), known), stale };
  } catch (error) {
    // The register can change under a saved site, and then its project must still open.
    if (!(error instanceof SiteRefused)) throw error;
    return { card: withUser(cardFrom(plots[0]!), known), stale: alone(error) };
  }
}

/** The data of a site as if it was one plot. */
async function sourcesOf(ids: string[]): Promise<ParcelSources> {
  const parts = (await loadPlots(ids)).map(partOf);
  return parts.length > 1 ? joinSources(parts).sources : parts[0]!.sources;
}

type Cuts = Record<keyof typeof VIEWS, DrawingCut>;
const ALL_VIEWS = Object.keys(VIEWS) as (keyof Cuts)[];
type Placed = Omit<DrawingCut, "image">;

export interface SavedCuts { plan: string; drawing: string; places: Record<keyof Cuts, Placed> }

/** Each cut is made once and kept for the same drawing of the same plan: the servers of municipalities refuse a computer that asks for much at a time. */
const planCuts = <K extends keyof Cuts>(ids: string[], names: K[]) =>
  shared(`plan ${ids.join(" ")}`, async (): Promise<Pick<Cuts, K> & { drawing: string }> => {
    const file = (folder: string, end: string) => join(folder, `${siteName(ids)}.plan-${end}`);
    let sources = await sourcesOf(ids);
    let act = mainPlan(sources);
    for (const folder of [CACHE, join(FIXTURES, "parcels")]) {
      const saved = await json<SavedCuts>(file(folder, "cuts.json"));
      if (saved?.plan && saved.plan === act?.id && (!act.drawings || act.drawings.some((d) => d.url === saved.drawing)) && names.every((n) => existsSync(file(folder, `${n}.png`))))
        return { ...(Object.fromEntries(await Promise.all(names.map(async (n) => [n, { ...saved.places[n], image: new Uint8Array(await readFile(file(folder, `${n}.png`))) }]))) as Pick<Cuts, K>), drawing: saved.drawing };
    }
    // The saved demo data is the same for everybody, so looking at a layer must not replace it.
    if (act && !act.drawings && !(await loadPlots(ids)).every((p) => p.fromFixture)) {
      await loadPlots(ids, true);
      sources = await sourcesOf(ids);
      act = mainPlan(sources);
      if (act && !act.drawings) throw new Error(say("Rejestr Urbanistyczny nie odpowiada", "the planning register does not answer"));
    }
    if (act?.drawings?.length) countFetch(owner());
    for (const sheet of act?.drawings ?? []) {
      const cuts = await cutDrawing(sheet, sources.polygon, sources.crs ?? "EPSG:2179", names.map((n) => VIEWS[n]));
      if (!cuts) continue;
      const places = Object.fromEntries(names.map((n, i) => [n, { box: cuts[i]!.box, width: cuts[i]!.width, height: cuts[i]!.height }])) as SavedCuts["places"];
      await Promise.all(names.map((n, i) => writeWhole(file(CACHE, `${n}.png`), cuts[i]!.image)));
      await writeWhole(file(CACHE, "cuts.json"), JSON.stringify({ plan: act!.id, drawing: sheet.url, places } satisfies SavedCuts));
      return { ...(Object.fromEntries(names.map((n, i) => [n, cuts[i]!])) as Pick<Cuts, K>), drawing: sheet.url };
    }
    throw new DrawingMissing(say("rejestr nie podaje rysunku planu dla tej działki", "the register gives no drawing of the plan for this plot"));
  });
/** Of one plot all the cuts are made at once, for the reading too. Of a site only the layer, because each plot is read by itself. */
const layerOf = async (ids: string[]) => (ids.length === 1 ? (await planCuts(ids, ALL_VIEWS)).layer : (await planCuts(ids, ["layer"])).layer);

/** The plan's drawing around the plot, to lay under the editor. */
export async function loadDrawing(id: string): Promise<{ image: string; box: DrawingCut["box"] }> {
  requireParcelId(id);
  const { card } = await loadCard(id);
  const { image, box } = await layerOf(card.plots.map((p) => p.id));
  const [ox, oy] = card.origin;
  return { image: `data:image/png;base64,${Buffer.from(image).toString("base64")}`, box: { minX: box.minX - ox, maxX: box.maxX - ox, minY: box.minY - oy, maxY: box.maxY - oy } };
}

/** Lines on a drawing, and digits on a scan, need a better eye than the smallest model has. */
const drawingModel = (purpose: "drawing" | "file" = "drawing"): ModelCall => {
  const spec = process.env.DRAWING_MODEL?.trim() || (modelName() === "claude-code:haiku" ? "claude-code:sonnet" : modelName());
  return inTurn(spec === "fake:demo" ? fakeCall : resolveCall(spec, process.env, purpose));
};

/** Finds the zone and the building lines on the official drawing, where the municipality gives them in no other form. */
async function readPlanDrawing(id: string, plan: string, documentUrl: string | null, signal?: AbortSignal, live?: Note): Promise<void> {
  const started = performance.now();
  const { near, wide, drawing } = await planCuts([id], ALL_VIEWS);
  const sources = await sourcesOf([id]);
  const act = mainPlan(sources)!;
  const pages = documentUrl ? await resolutionPages(documentUrl).then((all) => (all.some((p) => p.trim().length > 200) ? all : null), () => null) : null;
  const { reading, rejected } = await readDrawing(drawingModel(), act.id, sources.polygon, near, wide, pages, signal);
  live?.({ title: say("Odczyt rysunku planu", "Reading the plan's drawing"), detail: reading.zones.map((z) => `${z.symbol} ${Math.round(z.share)}%`).join(", ") || say(`Plan ${plan}: nie rozpoznano strefy.`, `Plan ${plan}: the zone was not recognised.`), path: ["chat", "extractZoning", "plan", "extractZoning", "model", "extractZoning"], ms: Math.round(performance.now() - started), ...(reading.zones.length && { tone: "ok" as const }) });
  if (!reading.zones.length)
    throw new DrawingMissing(rejected.length ? say(`model odczytał z rysunku symbol ${rejected.join(", ")}, ale nie ma go w uchwale`, `the model read the symbol ${rejected.join(", ")} from the drawing, but the resolution does not have it`) : say("model nie rozpoznał symbolu strefy na rysunku planu", "the model did not recognise the zone symbol on the drawing of the plan"));
  await writeWhole(join(CACHE, `${fixtureName(id)}.plan.json`), JSON.stringify({ ...reading, drawing } satisfies PlanReading));
}

const DAY_MS = 86_400_000;

export async function loadOrthophoto(id: string): Promise<Uint8Array> {
  const { card } = await loadCard(id);
  const site = siteName(card.plots.map((p) => p.id));
  const name = `${site}.jpg`;
  const standard = join(CACHE, `${site}.standard.jpg`);
  const recent = existsSync(standard) && Date.now() - (await stat(standard)).mtimeMs < DAY_MS;
  for (const path of [join(FIXTURES, "parcels", name), join(CACHE, name), ...(recent ? [standard] : [])]) {
    const saved = existsSync(path) ? new Uint8Array(await readFile(path)) : null;
    if (saved && isJpeg(saved) && !isBlank(saved)) return saved;
  }
  const [ox, oy] = card.origin;
  const b = bounds(card.polygon[0]!);
  const { image, detailed } = await shared(`photo ${site}`, () => fetchOrthophoto({ minX: b.minX + ox, minY: b.minY + oy, maxX: b.maxX + ox, maxY: b.maxY + oy }, card.crs));
  await writeWhole(detailed ? join(CACHE, name) : standard, image);
  return image;
}

const fresh = (id: string) => emptyProject(id, DEMO_PARCELS.find((p) => p.id === id)?.skill ?? null);

export const loadProject = async (id: string): Promise<Project> => (await store().get(owner(), id)) ?? fresh(id);

/** Other sites of this person that have the plot. */
export const sitesWith = (id: string): Promise<string[][]> => store().sitesWith(owner(), id);

export class ProjectChanged extends Error {}

/** `seen` is the version that the person changed. Without the check an old window would write over what the agent or another window saved. */
export const saveChanges = (id: string, patch: ProjectPatch, seen: string | undefined): Promise<Project> =>
  patchProject(id, (now) => {
    requireSeen(now, seen);
    return patch;
  });

function requireSeen(now: Project, seen: string | undefined): void {
  if (seen !== undefined && seen !== (now.version ?? "")) throw new ProjectChanged(say("Projekt zmienił się w międzyczasie w innym oknie albo w czacie. Pokazuję aktualny, a ostatnia zmiana stąd nie została zapisana.", "The project was changed meanwhile in another window or in the chat. This is the present one, and the last change from here was not saved."));
}

type ServerPatch = ProjectPatch & Pick<Project, "plots">;

/** A patch that depends on the project gets the one that is saved at that moment, and may refuse by throwing. */
export const patchProject = async (id: string, patch: ServerPatch | ((now: Project) => ServerPatch)): Promise<Project> =>
  store().change(owner(), id, (saved) => {
    const now = saved ?? fresh(id);
    return { ...now, ...(typeof patch === "function" ? patch(now) : patch) } as Project;
  }, fresh(id));

const sameSite = (a: Project, b: Project) => isDeepStrictEqual(plotsOf(a), plotsOf(b));
const SITE_CHANGED = () => say("Działki terenu zmieniły się w trakcie pracy agenta, więc jej wynik pominięto. Zleć ją ponownie.", "The plots of the site changed while the agent was working, so its result was left out. Ask for it again.");

export interface SiteChange {
  /** Labels of elements that end up outside the site. They stay where they are. */
  outside: string[];
  /** Set when other rules of the plan apply to most of the site, so the parameters have to be confirmed again. */
  zone: { before: string; after: string } | null;
  /** Plots that leave the site. */
  gone: string[];
}

const outsideOf = (card: ParcelCard, element: LayoutElement) => areaOf(subtract([[shapeOf(element)]], [card.polygon])) > 0.1;
const zonesOf = (card: ParcelCard) => [...new Set(planAreas(card).map(zoneName))].join("; ");

/** Makes the site of these plots, the main one first. With `check` it only says what would change. */
export async function changeSite(id: string, wanted: string[], seen: string | undefined, check: boolean): Promise<SiteChange & { card: ParcelCard; project: Project }> {
  requireOpened(id);
  wanted.forEach(requireParcelId);
  if (wanted[0] !== id) throw new SiteRefused(say("Projekt jest zapisany pod swoją główną działką, więc nie można jej odłączyć. Aby ją pominąć, zacznij projekt od innej działki.", "The project is saved under its main plot, so that plot cannot be taken out. To leave it out, start a project from another plot."));
  if (new Set(wanted).size < wanted.length) throw new SiteRefused(say("Ta działka już należy do terenu.", "This plot is already part of the site."));
  if (wanted.length > MAX_PLOTS) throw new SiteRefused(say(`Teren może mieć najwyżej ${MAX_PLOTS} działek.`, `A site can have at most ${MAX_PLOTS} plots.`));
  const project = await loadProject(id);
  const { card: before } = await loadCard(id);
  const card = withUser(cardFrom(...(await loadPlots(wanted))), project);
  const [was, is] = [zonesOf(before), zonesOf(card)];
  const change: SiteChange = {
    outside: [...new Set(project.variants.flatMap((v) => v.layout.elements).filter((e) => !e.existing && outsideOf(card, e) && !outsideOf(before, e)).map((e) => e.label))],
    zone: project.zoning && was !== is ? { before: was, after: is } : null,
    gone: plotsOf(project).filter((p) => !wanted.includes(p)),
  };
  if (check) return { ...change, card, project };
  const saved = await patchProject(id, (now) => {
    requireSeen(now, seen);
    return {
      plots: wanted.length > 1 ? wanted : undefined,
      ...(change.zone && now.zoning && { zoning: movedLimits(limitsNow(now.zoning, before), mainArea(before), planAreas(card)) }),
    };
  });
  return { ...change, card, project: saved };
}

export class DrawingMissing extends Error {
  override name = "DrawingMissing";
}

export const modelName = () => process.env.MODEL?.trim() || DEFAULT_MODEL;
export const isFakeModel = () => modelName() === "fake:demo";

export function modelStatus(): { ready: boolean; fake: boolean; name: string; message: string } {
  try {
    model("layout");
    return { ready: true, fake: isFakeModel(), name: modelName(), message: "" };
  } catch (error) {
    return { ready: false, fake: false, name: modelName(), message: error instanceof Error ? error.message : String(error) };
  }
}

const model = (purpose: Purpose, size?: Size): ModelCall => inTurn(isFakeModel() ? fakeCall : resolveCall(modelName(), process.env, purpose), size);

/** Two towns can give the same end of an address, so only the addresses of the demo plots may lead to them. */
async function demoResolution(url: string): Promise<string[] | null> {
  const plots = await Promise.all(DEMO_PARCELS.map(({ id }) => json<ParcelSources>(join(FIXTURES, "parcels", `${fixtureName(id)}.json`))));
  if (!plots.some((plot) => plot?.localPlans.some((plan) => plan.documentUrl === url))) return null;
  return json(join(FIXTURES, "resolutions", `${resolutionName(url)}.json`));
}

async function resolutionPages(url: string): Promise<string[]> {
  const cached = join(CACHE, `resolution-${createHash("sha256").update(url).digest("hex")}.json`);
  const saved = (await demoResolution(url)) ?? (await json<string[]>(cached));
  if (saved) return saved;
  const pages = await shared(`resolution ${url}`, () => readResolution(url));
  await writeWhole(cached, JSON.stringify(pages));
  return pages;
}

/** Reading a message is a small task, so on the Claude login a small model does it. */
export const commandModel = (purpose: Purpose): ModelCall => {
  const spec = process.env.COMMAND_MODEL?.trim() || (modelName().startsWith("claude-code:") ? "claude-code:haiku" : modelName());
  return inTurn(spec === "fake:demo" ? fakeCall : resolveCall(spec, process.env, purpose), "small");
};

/** Finds the plot that a message is about. `onlyPlace` is true when it asks for nothing more. */
export async function locate(text: string, { near, signal, live }: { near?: string; signal?: AbortSignal; live?: Note } = {}): Promise<Located<Both> & { onlyPlace: boolean }> {
  const started = performance.now();
  const noted = (found: Located<Both>, path: string[]) => live?.({ title: say("Szukanie działki", "Finding the plot"), detail: found.places.map((p) => p.id).join(", ") || inSpoken(found.problem) || say("Wiadomość nie podaje miejsca.", "The message names no place."), path: ["chat", "locate", ...path, "sources", "locate", "chat"], ms: Math.round(performance.now() - started) });
  const exact = await findExact(text);
  if (exact) {
    noted(exact, []);
    return { ...exact, onlyPlace: withoutParcels(text).trim().split(/\s+/).length <= 5 };
  }
  const query = await readPlace(commandModel("place"), text, signal);
  const found = await findQuery(query, near);
  noted(found, ["model", "locate"]);
  return { ...found, onlyPlace: query.onlyPlace };
}

/** For the search box: works without a model, which only helps when the registers do not know the words as typed. */
export async function search(text: string, signal?: AbortSignal): Promise<Located> {
  const found = (await locateExact(text)) ?? (await locateTyped(text));
  if (found.places.length || found.area || !modelStatus().ready || isFakeModel()) return found;
  const read = await asTask(() => readPlace(commandModel("place"), text, signal)).then(locateQuery, () => null);
  return read && (read.places.length || read.area) ? read : { ...found, problem: read?.problem || found.problem };
}

export async function command(id: string, text: string, selected: number, signal?: AbortSignal, live?: Note, found = false): Promise<Command> {
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const started = performance.now();
  const skills = await loadSkills();
  const shown = await withCatalogue(async () => [factsOf(card, project, selected, skills), plantFacts(project, selected, text)].filter(Boolean).join("\n"));
  const read = await readCommand(skilled(commandModel("command")), { shown, variants: project.variants.map((v) => v.layout.name), skills, found }, text, signal);
  live?.({ title: say("Model rozumie polecenie", "The model understands the request"), detail: inSpoken(MEANING[read.action]), path: ["chat", "readCommand", "model", "readCommand", "chat"], ms: Math.round(performance.now() - started) });
  return read;
}

/** `again` reads the drawing also when somebody has read it before. */
export async function readZoning(id: string, signal?: AbortSignal, live?: Note, again = false): Promise<Project & { notice: string }> {
  const before = await loadProject(id);
  const unreads: string[] = [];
  const ids = plotsOf(before);
  for (const plot of ids) {
    if (before.zoneSymbols?.[plot]?.trim() || (plot === id && before.zoneSymbol?.trim())) continue;
    const { localPlan } = await plotCard(plot);
    if (!localPlan?.drawing || (localPlan.zone && !(again && localPlan.zoneRead))) continue;
    try {
      await readPlanDrawing(plot, localPlan.plan, localPlan.documentUrl, signal, live);
    } catch (error) {
      if (signal?.aborted || error instanceof ModelUnavailable) throw error;
      if (!(error instanceof DrawingMissing)) console.error(error);
      const which = ids.length > 1 ? ` (${plot})` : "";
      unreads.push(say(`Nie udało się odczytać rysunku planu${which}: ${error instanceof Error ? error.message : String(error)}`, `The drawing of the plan could not be read${which}: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
  const unread = unreads.join(" ").slice(0, 300);
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const usable = limitsNow(project.zoning, card);
  const started = performance.now();
  const done = (path: string[]) => live?.({ title: say("Odczyt planu", "Reading the plan"), detail: say("Kod sprawdza, czy cytaty są w uchwale.", "Code checks that the quotes are in the resolution."), path: ["chat", "extractZoning", ...path, "store", "extractZoning", "chat"], ms: Math.round(performance.now() - started), tone: "ok" });
  const save = async (main: Zoning) => {
    const others = await readOthers(card, project, signal);
    const zoning: Zoning = { ...main, area: mainArea(card), ...(others.length && { others }) };
    let notice = "";
    const saved = await patchProject(id, (now) => {
      if (!sameSite(now, project)) {
        notice = SITE_CHANGED();
        return {};
      }
      if (isDeepStrictEqual(now.zoning, project.zoning)) return { zoning };
      notice = say("Parametry planu zmieniły się w trakcie odczytu. Zostały takie, jakie są teraz, a odczyt pominięto.", "The parameters of the plan changed during the reading. They stay as they are now, and the reading was left out.");
      return {};
    });
    return { ...saved, notice: [notice, card.localPlan?.zone ? unread : ""].filter(Boolean).join(" ") };
  };
  /** A failed reading must not replace limits that somebody typed or confirmed. */
  const kept = async (problem: string) => { done([]); return { ...(await loadProject(id)), notice: problem }; };
  if (!card.localPlan?.zone || !card.localPlan.documentUrl) {
    if (unread && usable && !usable.toRead) return kept(unread);
    const saved = await save({ ...zoningFromGeneralPlan(card.generalPlan), ...(unread && { unread }) });
    done([]);
    return saved;
  }
  const call = model("zoning");
  const use = project.brief.buildingType.trim();
  let pages: string[];
  try {
    pages = await resolutionPages(card.localPlan.documentUrl);
    if (!pages.some((p) => p.trim().length > 200)) throw new Error(say("dokument to skan bez tekstu", "the document is a scan without text"));
  } catch (error) {
    if (inBialystok(id)) throw error;
    const problem = say(`Nie udało się odczytać uchwały: ${error instanceof Error ? error.message : String(error)}`, `The resolution could not be read: ${error instanceof Error ? error.message : String(error)}`).slice(0, 300);
    if (usable && !usable.toRead) return kept([unread, problem].filter(Boolean).join(" "));
    const saved = await save({ ...zoningFromGeneralPlan(card.generalPlan), unread: problem });
    done(["plan", "extractZoning"]);
    return saved;
  }
  const { zoning } = await extractZoning(call, pages, card.localPlan.zone, use || "nie podano", signal);
  const saved = await save(use ? { ...zoning, rateUse: use } : zoning);
  done(["plan", "extractZoning", "model", "extractZoning"]);
  return saved;
}

/** The limits of the zones other than the main one. A zone whose resolution cannot be read keeps what it had, or gets the values of the general plan. */
async function readOthers(card: ParcelCard, { zoning, brief }: Project, signal?: AbortSignal): Promise<{ area: string; zoning: Zoning }[]> {
  const others: { area: string; zoning: Zoning }[] = [];
  const use = brief.buildingType.trim();
  for (const part of planAreas(card).slice(1)) {
    let read = zoningFromGeneralPlan(part.general);
    if (part.zone && part.documentUrl) try {
      const pages = await resolutionPages(part.documentUrl);
      if (!pages.some((p) => p.trim().length > 200)) throw new Error(say("dokument to skan bez tekstu", "the document is a scan without text"));
      read = (await extractZoning(model("zoning"), pages, part.zone, use || "nie podano", signal)).zoning;
      if (use) read.rateUse = use;
    } catch (error) {
      if (signal?.aborted || error instanceof ModelUnavailable) throw error;
      console.error(error);
      read = (zoning && zoningOf(zoning, part.id)) ?? { ...read, unread: say(`Nie udało się odczytać uchwały: ${error instanceof Error ? error.message : String(error)}`, `The resolution could not be read: ${error instanceof Error ? error.message : String(error)}`).slice(0, 300) };
    }
    others.push({ area: part.id, zoning: read });
  }
  return others;
}

export async function suggest(id: string, signal?: AbortSignal, live?: Note): Promise<Project> {
  const started = performance.now();
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const ask = modelStatus().ready ? model("skill", "small") : null;
  const call: ModelCall | null = ask && ((request) => ask({ ...request, signal }));
  const { skill, reason } = await suggestSkill(call, await loadSkills(), card, project.brief);
  const saved = await patchProject(id, (now) => ({ skillId: skill, skillReason: reason, ...(now.skillId === skill ? {} : { variants: [] }) }));
  live?.({ title: say("Dobór rodzaju projektu", "Choosing the kind of project"), detail: reason, path: ["chat", "suggestSkill", "skills", "suggestSkill", "store", "suggestSkill", "chat"], ms: Math.round(performance.now() - started), tone: "ok" });
  return saved;
}

const SAVED = ["runLayout", "store", "runLayout", "chat", "hub"];

async function layoutInput(id: string, withPhoto = true) {
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  if (withPhoto && card.plots.length < plotsOf(project).length) throw new LayoutRefused(say("Terenu nie da się już złożyć z zapisanych działek, więc agent nie ułoży na nim wariantu. Zmień działki terenu.", "The site cannot be put together from its saved plots any more, so the agent cannot lay out on it. Change the plots of the site."));
  const skill = (await loadSkills()).find((s) => s.id === project.skillId);
  if (!skill) throw new LayoutRefused(say("Najpierw wybierz skill.", "First choose a skill."));
  const garden = skill.rules.use === "garden";
  if (!garden && !project.zoning) throw new LayoutRefused(say("Najpierw odczytaj i zatwierdź parametry planu.", "First read and confirm the parameters of the plan."));
  const zoning = gardenZoning(limitsNow(project.zoning, card), card);
  const photo = garden && withPhoto ? await loadOrthophoto(id).catch(() => undefined) : undefined;
  return { card, project: { ...project, zoning }, skill, base: { card, zoning, skill, brief: project.brief, assumptions: project.assumptions, photo } };
}

/** What is saved here has to pass the same limits as a change by hand, or the person could never change it. */
function savableRun(run: Awaited<ReturnType<typeof runLayout>>) {
  const layout = savable(run.layout);
  if (!layout) throw new LayoutRefused(say("Agent przygotował zbyt złożony układ. Spróbuj ponownie albo poproś o prostszy.", "The agent made a layout that is too complex. Try again or ask for a simpler one."));
  return { layout, corrections: run.corrections, edited: false };
}

/** One list of Species for the whole work, so a change by an admin does not break the corrections of a design. */
export const generateLayouts = (id: string, signal?: AbortSignal, live?: Note) => withCatalogue(() => generate(id, signal, live));

async function generate(id: string, signal?: AbortSignal, live?: Note): Promise<Project & { notice: string }> {
  const { project: before, skill, base } = await layoutInput(id);
  const call = skilled(model("layout"));
  const runs = await Promise.allSettled(skill.variants.map((variant) => runLayout(call, { ...base, variant, signal, note: live }).then(savableRun)));
  const done = runs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const lost = runs.flatMap((r, i) => (r.status === "rejected" ? [{ name: skill.variants[i]!.name, reason: r.reason as unknown }] : []));
  if (!done.length) throw lost[0]!.reason;
  const project = await patchProject(id, (now) => {
    if (!sameSite(now, before)) throw new LayoutRefused(SITE_CHANGED());
    if (now.skillId !== skill.id) throw new LayoutRefused(say("W trakcie układania zmieniono skill. Ułóż warianty ponownie.", "The skill was changed during the work. Lay out the variants again."));
    if (!isDeepStrictEqual(now.variants, before.variants)) throw new LayoutRefused(say("Warianty zmieniły się w trakcie układania. Zostały takie, jakie są teraz, a nowe pominięto. Ułóż warianty ponownie.", "The variants changed while new ones were being laid out. They stay as they are now, and the new ones were left out. Lay out the variants again."));
    return { variants: done };
  });
  live?.({ title: say("Zapis wariantów", "Saving the variants"), path: SAVED, ms: null, tone: "ok" });
  return { ...project, notice: lost.map((l) => `${say(`Nie powstał wariant „${l.name}”`, `The variant “${variantName(l.name, [skill])}” was not made`)}: ${l.reason instanceof Error ? l.reason.message : String(l.reason)}`).join(" ") };
}

export const reviseLayout = (id: string, index: number, request: string, signal?: AbortSignal, live?: Note) => withCatalogue(() => revise(id, index, request, signal, live));

async function revise(id: string, index: number, request: string, signal?: AbortSignal, live?: Note): Promise<Project & { notice: string }> {
  const { project, base } = await layoutInput(id);
  const variant = project.variants[index];
  if (!variant) throw new LayoutRefused(say("Nie ma takiego wariantu.", "There is no such variant."));
  const edits = editsSince(variant.base, variant.layout.elements);
  if (request.length < 3 && !edits.length) throw new LayoutRefused(say("Opisz zmianę albo zmień coś na rysunku.", "Describe a change or change something on the drawing."));
  const run = await runLayout(skilled(model("revise")), { ...base, variant: { name: variant.layout.name, priority: variant.layout.priority }, change: { layout: variant.layout, request, edits }, signal, note: live }).then(savableRun);
  const saved = await patchProject(id, (latest) => {
    if (!sameSite(latest, project)) throw new LayoutRefused(SITE_CHANGED());
    if (latest.skillId !== project.skillId || !isDeepStrictEqual(latest.variants[index], variant))
      throw new LayoutRefused(say("Układ zmienił się w trakcie pracy agenta. Twoja zmiana została, a odpowiedź agenta pominięto. Wyślij polecenie ponownie.", "The layout changed while the agent was working. Your change stays, and the agent's answer was left out. Send the request again."));
    return { variants: latest.variants.map((v, i) => (i === index ? { ...run, edited: variant.edited } : v)) };
  });
  live?.({ title: say("Zapis wariantu", "Saving the variant"), path: SAVED, ms: null, tone: "ok" });
  const notice = takenBack(edits, run.layout.elements, variant.layout.elements);
  const back = flattened(variant.layout.elements, run.layout.elements).length > 0 && say("„Cofnij” przywraca wszystko sprzed tej poprawki.", "“Undo” brings back everything from before this correction.");
  return { ...saved, notice: [notice, back].filter(Boolean).join(" ") };
}

export async function exportInput(id: string, index: number) {
  const { card, project, skill } = await layoutInput(id, false);
  const variant = project.variants[index];
  if (!variant) throw new LayoutRefused(say("Nie ma takiego wariantu.", "There is no such variant."));
  return { card, project, skill, variant };
}

export { LayoutRefused, ModelUnavailable, ParcelNotFound };

/** Finds the plots that added files are about. The model only copies the place out, the registers search. */
export async function locateFiles(files: { id: string }[], { signal, live }: { signal?: AbortSignal; live?: Note } = {}): Promise<{ read: FilePlace[]; found: Located<Both>; missing: string[] }> {
  const started = performance.now();
  const read = await Promise.all(files.map(({ id }) => placeOfFile(id, drawingModel("file"), signal)));
  const all = await Promise.all(read.map(findFromFile));
  const places = all.flatMap((one) => one.places);
  const found = { places: places.filter(({ id }, at) => places.findIndex((other) => other.id === id) === at), area: all.find(({ area }) => area)?.area ?? null, problem: all.find(({ problem }) => problem.pl)?.problem ?? { pl: "", en: "" }, together: new Set(places.map((p) => p.id)).size > 1 && all.every((one) => one.places.length === 1 || one.together) };
  live?.({ title: say("Szukanie działki z pliku", "Finding the plot from a file"), detail: found.places.map(({ id }) => id).join(", ") || inSpoken(found.problem) || say("Plik nie podaje działki.", "The file names no plot."), path: ["chat", "readFile", "model", "readFile", "chat", "locate", "sources", "locate", "chat"], ms: Math.round(performance.now() - started) });
  return { read, found, missing: all.flatMap((one) => one.missing) };
}
