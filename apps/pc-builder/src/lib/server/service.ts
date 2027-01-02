import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inSpoken, type Language, say } from "language";
import { z } from "zod";
import { fakeCall } from "@/testing/fakeModel";
import { type BuildInput, type Proposal, proposeBuild, type Shortage, shortage, VARIANTS } from "../agent/build";
import { type ChatFacts, type Command, MEANING, readCommand } from "../agent/command";
import { skilled } from "agent-models/skills";
import { DEFAULT_MODEL, type ModelCall, ModelUnavailable, type Purpose, resolveCall } from "../agent/model";
import { type ReadNeeds, readNeeds } from "../agent/needs";
import type { ChatState } from "../chat/cards";
import { type Note, recorder, type Step } from "../flow/trace";
import { buildKey, buildName } from "../buildNames";
import { withMyPrices } from "../catalog";
import { type Quality, qualitySchema } from "../quality";
import { loadSkills, type Skill } from "../skills";
import { type Counted, trialOf } from "../trial";
import { type Build, type Fixed, type MyPrices, type Needs, type Part, partSchema, type PriceInfo, priceInfoSchema } from "../types";
import { cachedFile } from "./fileCache";
import { BadRequest, Conflict } from "./respond";
import { gated } from "./places";

const inCatalog = (file: string) => join(process.cwd(), "catalog", file);
export const loadCatalog = cachedFile(inCatalog("parts.json"), (text) => z.array(partSchema).parse(JSON.parse(text)));
const loadPrices = cachedFile(inCatalog("prices.json"), (text) => priceInfoSchema.parse(JSON.parse(text)));

const spec = () => process.env.MODEL?.trim() || DEFAULT_MODEL;
const model = (purpose?: Purpose): ModelCall => gated(spec() === "fake:demo" ? fakeCall : resolveCall(spec(), process.env, purpose));

export interface AppState {
  account: { id: string; name: string; url: string };
  quality: Quality | null;
  catalog: Part[];
  prices: PriceInfo;
  skills: Skill[];
  model: { ready: boolean; fake: boolean; name: string; message: string };
}

export async function appState(): Promise<Omit<AppState, "account">> {
  let message = "";
  try {
    model();
  } catch (error) {
    message = error instanceof ModelUnavailable ? error.message : say("Model jest niedostępny.", "The model is not available.");
  }
  const quality = await readFile(join(process.cwd(), "evals", "results.json"), "utf8").then((text) => qualitySchema.parse(JSON.parse(text)), () => null);
  return { quality, catalog: await loadCatalog(), prices: await loadPrices(), skills: await loadSkills(), model: { ready: !message, fake: spec() === "fake:demo", name: message ? "" : spec(), message } };
}

export type Traced<T> = T & { trace: Step[] };

export const understand = async (text: string, signal?: AbortSignal, live?: Note, budget: number | null = null): Promise<Traced<ReadNeeds>> => {
  const { trace, note } = recorder(live);
  note({ title: say("Opis trafia na serwer", "The description goes to the server"), detail: say("Strażnik wpuszcza tylko żądania z tego komputera.", "The guard lets in only requests from this computer."), path: ["user", "screen", "guard", "api-needs"], ms: null });
  const started = performance.now();
  const read = await readNeeds(model("needs"), await loadCatalog(), text, signal, budget);
  note({ title: say("Model odczytuje potrzeby", "The model reads the needs"), detail: say(`Zwraca pola formularza. Rozpoznane części, które już masz: ${Object.keys(read.owned).length}.`, `It returns the fields of the form. Parts found that you already have: ${Object.keys(read.owned).length}.`), path: ["api-needs", "readNeeds", "queue", "model", "queue", "readNeeds"], ms: Math.round(performance.now() - started) });
  note({ title: say("Pola wracają na ekran", "The fields come back to the screen"), detail: say("Możesz je poprawić, zanim ruszy dobór.", "You can correct them before the parts are chosen."), path: ["readNeeds", "api-needs", "guard", "screen", "tab"], ms: null });
  return { ...read, trace };
};

export const command = async (state: ChatFacts, text: string, signal?: AbortSignal, live?: Note): Promise<Command> => {
  const started = performance.now();
  const read = await readCommand(skilled(model("command")), state, text, signal);
  live?.({ title: say("Model rozumie polecenie", "The model understands the request"), detail: inSpoken(MEANING[read.action]), path: ["hub", "guard", "api-agent", "readCommand", "queue", "model", "queue", "readCommand", "api-agent"], ms: Math.round(performance.now() - started) });
  return read;
};

const inputFor = async (needs: Needs, fixed: Fixed, mine: MyPrices): Promise<Pick<BuildInput, "catalog" | "needs" | "fixed" | "skill">> => ({
  catalog: withMyPrices(await loadCatalog(), mine), needs, fixed, skill: (await loadSkills()).find((s) => s.id === needs.use)!,
});

export type Proposals = Traced<{ shortage: Shortage } | { proposals: Proposal[]; lost: string[] }>;

type Prepared = Awaited<ReturnType<typeof inputFor>>;
/** The steps before any build is made, the same for new builds and for a change. */
function begin(route: string, input: Prepared, mine: MyPrices, note: Note): Shortage | null {
  const own = Object.keys(mine).length;
  note({ title: say("Wymagania trafiają na serwer", "The requirements go to the server"), detail: own ? say(`Razem z nimi Twoje ceny: ${own}.`, `Your own prices go with them: ${own}.`) : say("Bez Twoich cen, więc liczą się szacunkowe.", "None of your own prices, so the estimates count."), path: own ? ["my-prices", "screen", "guard", route] : ["screen", "guard", route], ms: null });
  const started = performance.now();
  const short = shortage(input.catalog, input.fixed, input.needs, input.skill);
  note({ title: say("Kod liczy najtańszy zestaw", "Code works out the cheapest build"), detail: short ? say("Najtańszy pasujący zestaw kosztuje więcej niż budżet, więc model nie jest pytany.", "The cheapest build that works costs more than the budget, so the model is not asked.") : say("Budżet wystarcza na zestaw, który spełnia wymagania.", "The budget is enough for a build that meets the requirements."), path: [route, "cheapest", "rules", "cheapest", route], ms: Math.round(performance.now() - started) });
  if (short) note({ title: say("Ekran pokazuje, ile brakuje", "The screen shows how much is missing"), detail: say("Użytkownik widzi najtańszy zestaw i brakującą kwotę.", "The user sees the cheapest build and the missing amount."), path: [route, "guard", "screen"], ms: null });
  else note({ title: say("Kod wczytuje wskazówki", "Code loads the guide"), detail: say(`Plik skills/${input.skill.id}: na co wydać więcej, na czym oszczędzać.`, `File skills/${input.skill.id}: what to spend more on and where to save.`), path: [route, "propose", "skills", "propose"], ms: null });
  return short;
}
const shown = (route: string): Step => ({ title: say("Zestawy wracają na ekran", "The builds come back to the screen"), detail: say("Ekran jeszcze raz sprawdza je tymi samymi regułami, także po każdej Twojej zmianie.", "The screen checks them again with the same rules, also after each change you make."), path: ["propose", route, "guard", "screen", "tab"], ms: null });

/** `language` is that of the person's own words, for the reasons and the summary. */
export const propose = async (needs: Needs, fixed: Fixed, mine: MyPrices, signal?: AbortSignal, live?: Note, language?: Language): Promise<Proposals> => {
  const call = skilled(model("build"));
  const input = await inputFor(needs, fixed, mine);
  const { trace, note } = recorder(live);
  const short = begin("api-builds", input, mine, note);
  if (short) return { shortage: short, trace };
  const runs = await Promise.allSettled(VARIANTS.map((variant) => proposeBuild(call, { ...input, variant, language, signal, note })));
  const proposals = runs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!proposals.length) throw (runs[0] as PromiseRejectedResult).reason;
  note(shown("api-builds"));
  return { proposals, lost: VARIANTS.filter((_, i) => runs[i]!.status === "rejected").map((v) => v.name), trace };
};

export const revise = async (needs: Needs, fixed: Fixed, mine: MyPrices, current: Build, name: string, request: string, signal?: AbortSignal, live?: Note, language?: Language): Promise<Proposals> => {
  const call = skilled(model("revise"));
  const input = await inputFor(needs, fixed, mine);
  const { trace, note } = recorder(live);
  const short = begin("api-revise", input, mine, note);
  if (short) return { shortage: short, trace };
  const variant = VARIANTS.find((v) => v.name === buildKey(name)) ?? VARIANTS[0];
  const proposals = [await proposeBuild(call, { ...input, variant, current, request, language, signal, note })];
  note(shown("api-revise"));
  return { proposals, lost: [], trace };
};

/** Null when one of the parts has no price, so no budget can be judged. */
export async function countedFor({ needs, fixed, proposals }: Pick<ChatState, "needs" | "fixed" | "proposals">, name: string, mine: MyPrices = {}): Promise<Counted | null> {
  const proposal = proposals?.find((p) => buildKey(p.name) === buildKey(name));
  if (!proposal) throw new BadRequest(say("Nie ma takiego zestawu.", "There is no such build."));
  const input = await inputFor(needs, fixed, mine);
  return trialOf(input.catalog, input.skill, needs, fixed, { ...proposal, name: buildName(proposal.name) });
}

export async function countedOrWhy(state: Parameters<typeof countedFor>[0], name: string, mine: MyPrices): Promise<Counted> {
  const counted = await countedFor(state, name, mine);
  if (!counted) throw new Conflict(say("Jedna z części nie ma ceny, więc nie da się policzyć innego budżetu.", "One of the parts has no price, so another budget cannot be counted."));
  return counted;
}
