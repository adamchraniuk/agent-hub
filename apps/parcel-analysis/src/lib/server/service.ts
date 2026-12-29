import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Both, inSpoken, say } from "language";
import { fakeCall } from "@/testing/fakeModel";
import { type Command, MEANING, readCommand } from "../agent/command";
import { skilled } from "../agent/hubSkills";
import { LayoutRefused, runLayout, suggestSkill } from "../agent/layout";
import { DEFAULT_MODEL, type ModelCall, ModelUnavailable, resolveCall } from "../agent/model";
import { readPlace } from "../agent/place";
import { extractZoning, gardenZoning, zoningFromGeneralPlan } from "../agent/zoning";
import { withUser } from "../card";
import { factsOf } from "../chat/facts";
import { DEMO_PARCELS, fixtureName } from "../demo";
import { editsSince } from "../edits";
import type { Note } from "../flow/trace";
import { bounds } from "../geo/polygon";
import { named, variantName } from "../names";
import { findExact, findQuery, type Located, locateExact, locateQuery, locateTyped } from "../locate";
import { emptyProject, type Project, type ProjectPatch, savable } from "../project";
import { loadSkills } from "../skills";
import { inBialystok, PARCEL_ID } from "../parcelId";
import { fetchParcel } from "../sources/fetchParcel";
import { fetchOrthophoto, isJpeg } from "../sources/orthophoto";
import { readResolution } from "../sources/resolution";
import { ParcelNotFound } from "../sources/uldk";
import type { ParcelCard, ParcelSources, Zoning } from "../types";
import { cardFrom } from "./cards";
import { writeWhole } from "./files";
import { asTask, inTurn, shared, type Size } from "./gate";
import { countFetch } from "./limits";
import { owner } from "./owner";
import { store } from "./store";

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
  if (!PARCEL_ID.test(id)) throw new ParcelNotFound(say("Podaj pełny identyfikator działki, np. 206101_1.0002.506/19.", "Give the full id of the plot, such as 206101_1.0002.506/19."));
}

export async function loadCard(id: string, refresh = false): Promise<{ card: ParcelCard; stale: string | null }> {
  requireParcelId(id);
  const [cached, fixed] = dataFiles(id);
  const known = await loadProject(id);
  const cardOf = (data: string, fromFixture: boolean) => withUser(cardFrom(data, fromFixture), known);
  const saved = async () => {
    const live = await text(cached);
    if (live) return cardOf(live, false);
    const fixture = await text(fixed);
    return fixture ? cardOf(fixture, true) : null;
  };
  const before = await saved();
  if (before && !refresh) return { card: before, stale: null };
  try {
    countFetch(owner());
    const data = await shared(`parcel ${id}`, async () => {
      const justSaved = before ? null : await text(cached);
      if (justSaved) return justSaved;
      const fetched = JSON.stringify(await fetchParcel(id));
      if (!before) await writeWhole(cached, fetched);
      return fetched;
    });
    const card = cardOf(data, false);
    if (before && card.failed.length > before.failed.length) return { card: before, stale: say("Nie odświeżono: ", "Not refreshed: ") + (JSON.parse(data) as ParcelSources).failures.map((f) => named(f.message)).join("; ") };
    if (before) await writeWhole(cached, data);
    return { card, stale: null };
  } catch (error) {
    if (error instanceof ParcelNotFound || !before) throw error;
    return { card: before, stale: say(`Nie odświeżono: ${error instanceof Error ? error.message : String(error)}`, `Not refreshed: ${error instanceof Error ? error.message : String(error)}`) };
  }
}

const DAY_MS = 86_400_000;

export async function loadOrthophoto(id: string): Promise<Uint8Array> {
  const { card } = await loadCard(id);
  const name = `${fixtureName(id)}.jpg`;
  const standard = join(CACHE, `${fixtureName(id)}.standard.jpg`);
  const recent = existsSync(standard) && Date.now() - (await stat(standard)).mtimeMs < DAY_MS;
  for (const path of [join(FIXTURES, "parcels", name), join(CACHE, name), ...(recent ? [standard] : [])]) {
    const saved = existsSync(path) ? new Uint8Array(await readFile(path)) : null;
    if (saved && isJpeg(saved)) return saved;
  }
  const [ox, oy] = card.origin;
  const b = bounds(card.polygon[0]!);
  const { image, detailed } = await shared(`photo ${id}`, () => fetchOrthophoto({ minX: b.minX + ox, minY: b.minY + oy, maxX: b.maxX + ox, maxY: b.maxY + oy }, card.crs));
  await writeWhole(detailed ? join(CACHE, name) : standard, image);
  return image;
}

const fresh = (id: string) => emptyProject(id, DEMO_PARCELS.find((p) => p.id === id)?.skill ?? null);

export const loadProject = async (id: string): Promise<Project> => (await store().get(owner(), id)) ?? fresh(id);

/** A patch that depends on the project gets the one that is saved at that moment, and may refuse by throwing. */
export const patchProject = async (id: string, patch: ProjectPatch | ((now: Project) => ProjectPatch)): Promise<Project> =>
  store().change(owner(), id, (saved) => {
    const now = saved ?? fresh(id);
    return { ...now, ...(typeof patch === "function" ? patch(now) : patch) } as Project;
  }, fresh(id));

export const modelName = () => process.env.MODEL?.trim() || DEFAULT_MODEL;
export const isFakeModel = () => modelName() === "fake:demo";

export function modelStatus(): { ready: boolean; fake: boolean; name: string; message: string } {
  try {
    model();
    return { ready: true, fake: isFakeModel(), name: modelName(), message: "" };
  } catch (error) {
    return { ready: false, fake: false, name: modelName(), message: error instanceof Error ? error.message : String(error) };
  }
}

const model = (size?: Size): ModelCall => inTurn(isFakeModel() ? fakeCall : resolveCall(modelName(), process.env), size);

/** The files are named by the last part of the address, which other towns use too, so only the addresses of the demo plots may lead to them. */
async function demoResolution(url: string): Promise<string[] | null> {
  const plots = await Promise.all(DEMO_PARCELS.map(({ id }) => json<ParcelSources>(join(FIXTURES, "parcels", `${fixtureName(id)}.json`))));
  if (!plots.some((plot) => plot?.localPlans.some((plan) => plan.documentUrl === url))) return null;
  return json(join(FIXTURES, "resolutions", `${url.split("/").at(-1)!.replace(/\.pdf$/i, "").replace(/[^\w-]/g, "")}.json`));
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
export const commandModel = (): ModelCall => {
  const spec = process.env.COMMAND_MODEL?.trim() || (modelName().startsWith("claude-code:") ? "claude-code:haiku" : modelName());
  return inTurn(spec === "fake:demo" ? fakeCall : resolveCall(spec, process.env), "small");
};

/** Finds the plot that a message is about. `onlyPlace` is true when it asks for nothing more. */
export async function locate(text: string, { signal, live }: { signal?: AbortSignal; live?: Note } = {}): Promise<Located<Both> & { onlyPlace: boolean }> {
  const started = performance.now();
  const noted = (found: Located<Both>, path: string[]) => live?.({ title: say("Szukanie działki", "Finding the plot"), detail: found.places.map((p) => p.id).join(", ") || inSpoken(found.problem) || say("Wiadomość nie podaje miejsca.", "The message names no place."), path: ["chat", "locate", ...path, "sources", "locate", "chat"], ms: Math.round(performance.now() - started) });
  const exact = await findExact(text);
  if (exact) {
    noted(exact, []);
    return { ...exact, onlyPlace: text.trim().split(/\s+/).length <= 6 };
  }
  const query = await readPlace(commandModel(), text, signal);
  const found = await findQuery(query);
  noted(found, ["model", "locate"]);
  return { ...found, onlyPlace: query.onlyPlace };
}

/** For the search box: works without a model, which only helps when the registers do not know the words as typed. */
export async function search(text: string, signal?: AbortSignal): Promise<Located> {
  const found = (await locateExact(text)) ?? (await locateTyped(text));
  if (found.places.length || found.area || !modelStatus().ready || isFakeModel()) return found;
  const read = await asTask(() => readPlace(commandModel(), text, signal)).then(locateQuery, () => null);
  return read && (read.places.length || read.area) ? read : { ...found, problem: read?.problem || found.problem };
}

export async function command(id: string, text: string, selected: number, signal?: AbortSignal, live?: Note, found = false): Promise<Command> {
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const started = performance.now();
  const skills = await loadSkills();
  const read = await readCommand(skilled(commandModel()), { shown: factsOf(card, project, selected, skills), variants: project.variants.map((v) => v.layout.name), skills, found }, text, signal);
  live?.({ title: say("Model rozumie polecenie", "The model understands the request"), detail: inSpoken(MEANING[read.action]), path: ["chat", "readCommand", "model", "readCommand", "chat"], ms: Math.round(performance.now() - started) });
  return read;
}

export async function readZoning(id: string, signal?: AbortSignal, live?: Note): Promise<Project & { notice: string }> {
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const started = performance.now();
  const done = (path: string[]) => live?.({ title: say("Odczyt planu", "Reading the plan"), detail: say("Kod sprawdza, czy cytaty są w uchwale.", "Code checks that the quotes are in the resolution."), path: ["chat", "extractZoning", ...path, "store", "extractZoning", "chat"], ms: Math.round(performance.now() - started), tone: "ok" });
  const save = async (zoning: Zoning) => {
    let notice = "";
    const saved = await patchProject(id, (now) => {
      if (isDeepStrictEqual(now.zoning, project.zoning)) return { zoning };
      notice = say("Parametry planu zmieniły się w trakcie odczytu. Zostały takie, jakie są teraz, a odczyt pominięto.", "The parameters of the plan changed during the reading. They stay as they are now, and the reading was left out.");
      return {};
    });
    return { ...saved, notice };
  };
  if (!card.localPlan?.zone || !card.localPlan.documentUrl) {
    const saved = await save(zoningFromGeneralPlan(card.generalPlan));
    done([]);
    return saved;
  }
  const call = model();
  const use = project.brief.buildingType.trim();
  let pages: string[];
  try {
    pages = await resolutionPages(card.localPlan.documentUrl);
    if (!pages.some((p) => p.trim().length > 200)) throw new Error(say("dokument to skan bez tekstu", "the document is a scan without text"));
  } catch (error) {
    if (inBialystok(id)) throw error;
    const zoning: Zoning = { ...zoningFromGeneralPlan(card.generalPlan), unread: say(`Nie udało się odczytać uchwały: ${error instanceof Error ? error.message : String(error)}`, `The resolution could not be read: ${error instanceof Error ? error.message : String(error)}`).slice(0, 300) };
    const saved = await save(zoning);
    done(["plan", "extractZoning"]);
    return saved;
  }
  const { zoning } = await extractZoning(call, pages, card.localPlan.zone, use || "nie podano", signal);
  const saved = await save(use ? { ...zoning, rateUse: use } : zoning);
  done(["plan", "extractZoning", "model", "extractZoning"]);
  return saved;
}

export async function suggest(id: string, signal?: AbortSignal, live?: Note): Promise<Project> {
  const started = performance.now();
  const { card } = await loadCard(id);
  const project = await loadProject(id);
  const ask = modelStatus().ready ? model("small") : null;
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
  const skill = (await loadSkills()).find((s) => s.id === project.skillId);
  if (!skill) throw new LayoutRefused(say("Najpierw wybierz skill.", "First choose a skill."));
  const garden = skill.rules.use === "garden";
  if (!garden && !project.zoning) throw new LayoutRefused(say("Najpierw odczytaj i zatwierdź parametry planu.", "First read and confirm the parameters of the plan."));
  const zoning = project.zoning ?? gardenZoning(null, card);
  const photo = garden && withPhoto ? await loadOrthophoto(id).catch(() => undefined) : undefined;
  return { card, project: { ...project, zoning }, skill, base: { card, zoning, skill, brief: project.brief, assumptions: project.assumptions, photo } };
}

/** What is saved here has to pass the same limits as a change by hand, or the person could never change it. */
function savableRun(run: Awaited<ReturnType<typeof runLayout>>) {
  const layout = savable(run.layout);
  if (!layout) throw new LayoutRefused(say("Agent przygotował zbyt złożony układ. Spróbuj ponownie albo poproś o prostszy.", "The agent made a layout that is too complex. Try again or ask for a simpler one."));
  return { layout, corrections: run.corrections, edited: false };
}

export async function generateLayouts(id: string, signal?: AbortSignal, live?: Note): Promise<Project & { notice: string }> {
  const { project: before, skill, base } = await layoutInput(id);
  const call = skilled(model());
  const runs = await Promise.allSettled(skill.variants.map((variant) => runLayout(call, { ...base, variant, signal, note: live }).then(savableRun)));
  const done = runs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const lost = runs.flatMap((r, i) => (r.status === "rejected" ? [{ name: skill.variants[i]!.name, reason: r.reason as unknown }] : []));
  if (!done.length) throw lost[0]!.reason;
  const project = await patchProject(id, (now) => {
    if (now.skillId !== skill.id) throw new LayoutRefused(say("W trakcie układania zmieniono skill. Ułóż warianty ponownie.", "The skill was changed during the work. Lay out the variants again."));
    if (!isDeepStrictEqual(now.variants, before.variants)) throw new LayoutRefused(say("Warianty zmieniły się w trakcie układania. Zostały takie, jakie są teraz, a nowe pominięto. Ułóż warianty ponownie.", "The variants changed while new ones were being laid out. They stay as they are now, and the new ones were left out. Lay out the variants again."));
    return { variants: done };
  });
  live?.({ title: say("Zapis wariantów", "Saving the variants"), path: SAVED, ms: null, tone: "ok" });
  return { ...project, notice: lost.map((l) => `${say(`Nie powstał wariant „${l.name}”`, `The variant “${variantName(l.name, [skill])}” was not made`)}: ${l.reason instanceof Error ? l.reason.message : String(l.reason)}`).join(" ") };
}

export async function reviseLayout(id: string, index: number, request: string, signal?: AbortSignal, live?: Note): Promise<Project> {
  const { project, base } = await layoutInput(id);
  const variant = project.variants[index];
  if (!variant) throw new LayoutRefused(say("Nie ma takiego wariantu.", "There is no such variant."));
  const edits = editsSince(variant.base, variant.layout.elements);
  if (request.length < 3 && !edits.length) throw new LayoutRefused(say("Opisz zmianę albo zmień coś na rysunku.", "Describe a change or change something on the drawing."));
  const run = await runLayout(skilled(model()), { ...base, variant: { name: variant.layout.name, priority: variant.layout.priority }, change: { layout: variant.layout, request, edits }, signal, note: live }).then(savableRun);
  const saved = await patchProject(id, (latest) => {
    if (latest.skillId !== project.skillId || !isDeepStrictEqual(latest.variants[index], variant))
      throw new LayoutRefused(say("Układ zmienił się w trakcie pracy agenta. Twoja zmiana została, a odpowiedź agenta pominięto. Wyślij polecenie ponownie.", "The layout changed while the agent was working. Your change stays, and the agent's answer was left out. Send the request again."));
    return { variants: latest.variants.map((v, i) => (i === index ? run : v)) };
  });
  live?.({ title: say("Zapis wariantu", "Saving the variant"), path: SAVED, ms: null, tone: "ok" });
  return saved;
}

export async function exportInput(id: string, index: number) {
  const { card, project, skill } = await layoutInput(id, false);
  const variant = project.variants[index];
  if (!variant) throw new LayoutRefused(say("Nie ma takiego wariantu.", "There is no such variant."));
  return { card, project, skill, variant };
}

export { LayoutRefused, ModelUnavailable, ParcelNotFound };
