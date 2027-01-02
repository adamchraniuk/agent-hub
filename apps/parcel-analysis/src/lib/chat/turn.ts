import { isDeepStrictEqual } from "node:util";
import { inSpoken, say, spoken } from "language";
import { inLanguage } from "language/server";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { z } from "zod";
import { BUTTONS, buttonWish, changesSite, type Command, fromButton, fromSiteButton, showWords, siteWords, wantsReplaced, withoutAgain } from "../agent/command";
import { hubSkills, withHubSkills } from "agent-models/skills";
import type { Note, Step } from "../flow/trace";
import type { FilePlace } from "../agent/document";
import type { Point } from "../geo/polygon";
import { designText, poisonText } from "../garden/designText";
import { coordinates } from "../locate";
import { editsSince, takenBack } from "../edits";
import { variantName } from "../names";
import { PARCEL_ID, parcelsIn, plotNumbers, precinctOf, withoutParcels } from "../parcelId";
import type { Project, ProjectPatch } from "../project";
import { FILES } from "../server/messageFiles";
import { asTask } from "../server/gate";
import { shownError } from "../server/respond";
import { limitsNow, mainArea } from "../agent/zoning";
import { changeSite, command, generateLayouts, LayoutRefused, loadCard, locate, locateFiles, loadProject, patchProject, ParcelNotFound, readZoning, reviseLayout, suggest } from "../server/service";
import { owner } from "../server/owner";
import { store, withCatalogue } from "../server/store";
import { ONE_SITE, plotsOf, SiteRefused, siteTitle } from "../site";
import { loadSkills } from "../skills";
import { replyLanguage } from "../textLanguage";
import type { Layout, ParcelCard, ZoningKey } from "../types";
import { num, PARAMETERS } from "./facts";

const MAX_REQUEST = 1000;
const MAX_WISHES = 1500;

export const chatRequest = z.strictObject({
  /** Empty when the message has only files. */
  text: z.string().trim().max(4000),
  files: z.array(z.object({ id: z.string().max(200), name: z.string().max(255) })).max(FILES.atOnce, { error: () => say(`Najwyżej ${FILES.atOnce} pliki naraz.`, `At most ${FILES.atOnce} files at once.`) }).default([]),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.object({ parcelId: z.string().max(60) }).nullable(),
  /** The project that is open beside the conversation. Only a hint from the page: the person may have no such project. */
  open: z.string().max(60).optional(),
  /** The layout that is open in the editor. */
  selected: z.number().int().min(0).max(10).optional(),
  /** The key of the Artifact that the last card is. */
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
}).refine(({ text, files }) => text || files.length, { error: () => say("Wiadomość jest pusta.", "The message is empty.") });
export interface ParcelCardData {
  /** The main plot of a site. */
  parcelId: string;
  /** All plots of a site of several, the main one first. */
  plots?: string[];
  area: number;
  zone: string | null;
  variants: number;
  zoningRead: boolean;
  zoningConfirmed: boolean;
}
/** Shows a map in which the user picks the plot. Without `at` it shows the whole country. */
export interface MapData {
  label: string;
  at: Point | null;
  zoom: number;
}
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; parcel: ParcelCardData; map: MapData; artifact: { kind: "parcel"; key: string; name: string }; choices: { label: string; send: string }[] }>;
type Chunk = InferUIMessageChunk<ChatMessage>;

/** The reason was saved in the language of the screen at that time, so another language gets only the fact. */
function saidUnread(unread: string): string {
  const fact = say("Nie udało się odczytać uchwały", "The resolution could not be read");
  return unread.startsWith(fact) ? unread : fact;
}

/** What a person sees of a project. The words of the agent about a drawing are left out, because they are new after each try. */
const seen = ({ version: _, variants, ...rest }: Project) => ({ ...rest, variants: variants.map(({ layout }) => ({ name: layout.name, elements: layout.elements })) });

/** The reasons of all variants. What was already said about one is not repeated for the next, except a warning, without which the next would look safe. */
function reasons(variants: { name: string; layout: Layout }[]): string {
  const said = new Set<string>();
  return variants.flatMap(({ name, layout }) => {
    const own = [layout.rationale, layout.about?.notes ?? ""].join(" ").split(/(?<=[.!?])\s+/).filter((s) => s && !said.has(s) && said.add(s));
    const poison = poisonText(layout);
    if (poison) own.unshift(poison);
    return own.length ? [`**${name}**: ${own.join(" ")}`] : [];
  }).join("\n\n");
}

/** What was read from the files, so that a person can see a wrong digit. */
function readFrom(files: FilePlace[]): string {
  const named = files.flatMap(({ plots, town, municipality, street, building }) => {
    const where = town ?? municipality;
    if (!plots.length) return street || building ? [[where, [street, building].filter(Boolean).join(" ")].filter(Boolean).join(", ")] : [];
    return plots.map(({ number, precinctNumber, precinctName }) => {
      const precinct = [precinctNumber, precinctName].filter(Boolean).join(" ");
      return [say(`działka ${number}`, `plot ${number}`), precinct && say(`obręb ${precinct}`, `precinct ${precinct}`), where].filter(Boolean).join(", ");
    });
  });
  return named.length ? `${say("Odczytałem z pliku", "I read from the file")}: ${named.join("; ")}.` : "";
}

/** One answer in a chat about a plot. It uses the same functions as the editor, so both see the same project. */
export function chatTurn({ text: message, files, last: lastCard, open, selected = 0, skills: fromHub }: z.infer<typeof chatRequest>, signal: AbortSignal): ReadableStream<Chunk> {
  let doing = say("Pracuję.", "Working.");
  let noteChange = async () => {};
  const pressed = fromSiteButton(message);
  /** What to do. The plots that a button names are read from it once, so they do not stay in the wish. */
  const text = pressed ? pressed.wish : message;
  return createUIMessageStream<ChatMessage>({
    onError: shownError,
    execute: ({ writer }) => withHubSkills(fromHub, () => asTask(async () => {
      const status = (words: string) => {
        doing = words;
        writer.write({ type: "data-status", data: { text: words }, transient: true });
      };
      const live: Note = (step) => writer.write({ type: "data-step", data: step, transient: true });
      const language = replyLanguage(withoutAgain(text) || message);
      const sameLanguage = language === spoken();
      /** The whole reply is in the language of the message, and everything around it in that of the screen. */
      const reply = (words: () => string) => {
        const textId = generateId();
        writer.write({ type: "text-start", id: textId });
        writer.write({ type: "text-delta", id: textId, delta: inLanguage(language, words) });
        writer.write({ type: "text-end", id: textId });
      };
      const choose = (data: { label: string; send: string }[]) => writer.write({ type: "data-choices", data });

      const inText = parcelsIn(text);
      const beside = open && !pressed ? await store().get(owner(), open) : null;
      const last = open && !pressed ? beside && { parcelId: open } : lastCard;
      if (open && !pressed && !beside && !files.length && (inText.length ? changesSite(text) : !coordinates(text)))
        return reply(() => say(`Nie masz projektu działki ${open}, więc niczego nie zmieniam. Otwórz swój projekt albo napisz numer działki w wiadomości.`, `You have no project of plot ${open}, so I change nothing. Open a project of yours, or write the number of the plot in the message.`));
      const aboutOpen = !!last && inText.length > 0 && !inText.includes(last.parcelId) && changesSite(text);
      /** The plots that are to be one site. */
      let site = pressed?.ids ?? (inText.length > 1 && !aboutOpen ? inText : null);
      let id = aboutOpen ? last.parcelId : (site ?? inText)[0] ?? (coordinates(text) ? undefined : last?.parcelId);
      const ONLY_SHOW: Command = { action: "show", skill: null, variant: null, answer: "" };
      let read: Command | null = null;
      const known = await loadSkills();
      /** Names of variants, tabs and buttons are those on the screen, or the person would not find them. */
      const screen = spoken();
      const shownName = (name: string) => inLanguage(screen, () => variantName(name, known));
      const [planTab, briefTab, pointButton] = [say("Plan", "Plan"), say("Zamierzenie", "Brief"), say("Wskaż na rysunku", "Point on the drawing")];
      let intro = () => "";
      let named = false;
      if (files.length) {
        status(say("Czytam plik i szukam działki.", "Reading the file and looking for the plot."));
        const { read: inFiles, found, missing } = await locateFiles(files, { signal, live });
        const said = () => readFrom(inFiles);
        const absent = () => (missing.length ? ` ${say(`W rejestrze nie znalazłem: ${missing.join(", ")}.`, `I did not find in the register: ${missing.join(", ")}.`)}` : "");
        const together = !!found.together && !missing.length;
        if ((found.places.length !== 1 && !together) || (missing.length && text)) {
          if (found.places.length) {
            choose(found.places.map((p) => ({ label: inSpoken(p.label), send: text ? `${p.id}: ${text}` : inSpoken(showWords(p.id)) })));
            return reply(() => `${said()}${absent()} ${say("O którą działkę chodzi?", "Which plot do you mean?")}`);
          }
          writer.write({ type: "data-map", data: found.area ? { ...found.area, label: inSpoken(found.area.label) } : { label: "", at: null, zoom: 6 } });
          return reply(() => `${said() || say("Nie znalazłem w pliku numeru działki ani jej adresu.", "I found no plot number and no address of the plot in the file.")} ${found.problem[spoken()]} ${say("Wskaż działkę na mapie albo napisz jej numer z obrębem i miejscowością.", "Point to the plot on the map, or write its number with the precinct and the town.")}`.replace(/ {2,}/g, " "));
        }
        const [place] = found.places;
        id = place!.id;
        if (together) site = found.places.map((p) => p.id);
        intro = () => `${said()}${absent()} ${together ? say("Sprawdź, czy to te działki.", "Check that they are the right ones.") : say(`W rejestrze to ${place!.id}, ${place!.where.pl}. Sprawdź, czy to ta działka.`, `In the register it is ${place!.id}, ${place!.where.en}. Check that it is the right one.`)} `;
        named = true;
        if (!text) read = ONLY_SHOW;
      }
      if (site && !read) {
        named = true;
        if (!withoutParcels(text).replace(/(?<!\p{L})(?:pokaż|otwórz|połącz|działk\p{L}*|teren|show|open|join|the|plots?|site|and|i|oraz|z|with)(?!\p{L})|[\s,.;:!+&]/giu, "")) read = ONLY_SHOW;
      }
      const button = id && !files.length ? fromButton(text, id) : null;
      if (id && !site && !button && !read) {
        status(say("Sprawdzam, czego dotyczy wiadomość.", "Checking what the message is about."));
        read = await command(id, text, selected, signal, live, named);
      }
      if (aboutOpen && read?.action === "find") {
        id = inText[0]!;
        site = inText.length > 1 ? inText : null;
        named = true;
        read = null;
      }
      if (!id || (read?.action === "find" && !named && !inText.length)) {
        status(say("Szukam działki.", "Looking for the plot."));
        const found = await locate(text, { near: id, signal, live });
        if (found.places.length !== 1 && !found.together) {
          if (found.places.length) {
            choose(found.places.map((p) => ({ label: inSpoken(p.label), send: inSpoken(showWords(p.id)) })));
            return reply(() => say("Pasuje kilka działek. O którą chodzi?", "Several plots match. Which one do you mean?"));
          }
          writer.write({ type: "data-map", data: found.area ? { ...found.area, label: inSpoken(found.area.label) } : { label: "", at: null, zoom: 6 } });
          return reply(() => found.area ? say(`${found.problem.pl} Pokazuję na mapie: ${found.area.label.pl}. Kliknij swoją działkę.`, `${found.problem.en} The map shows: ${found.area.label.en}. Click your plot.`) : say(`${found.problem.pl || "O którą działkę chodzi?"} Podaj adres z miejscowością, współrzędne albo obręb i numer działki. Możesz też wskazać działkę na mapie.`, `${found.problem.en || "Which plot do you mean?"} Give an address with the town, coordinates, or the precinct and number of the plot. You can also point to the plot on the map.`));
        }
        const [place] = found.places;
        id = place!.id;
        if (found.together) site = found.places.map((p) => p.id);
        else intro = () => say(`${place!.label.pl}: to działka ${place!.id}, ${place!.where.pl}. `, `${place!.label.en}: this is plot ${place!.id}, ${place!.where.en}. `);
        named = true;
        read = found.onlyPlace ? ONLY_SHOW : null;
      }

      if (site && !pressed) {
        // Naming some plots of a site is no wish to take the others out.
        const all = await Promise.all([...(last ? [last.parcelId] : []), ...site].map(async (p) => plotsOf(await loadProject(p))));
        site = all.find((plots) => plots.length > site!.length && site!.every((p) => plots.includes(p))) ?? site;
      }
      if (site) {
        const same = (a: string[]) => a.length === site!.length && a.every((p) => site!.includes(p));
        // The same plots may already be a project under another main plot.
        const owned = await Promise.all(site.map(async (p) => same(plotsOf(await loadProject(p)))));
        const main = pressed?.sure ? site[0]! : site[owned.indexOf(true)] ?? (last && site.includes(last.parcelId) ? last.parcelId : site[0]!);
        id = main;
        site = [main, ...site.filter((p) => p !== main)];
      }
      const started = performance.now();
      let card: ParcelCard = (await loadCard(id)).card;
      live({ title: say("Karta działki", "Plot card"), detail: say("Wymiary liczy kod.", "Code computes the dimensions."), path: ["hub", "chat", "loadCard", "cache", "loadCard", "chat"], ms: Math.round(performance.now() - started) });
      const plot = id;
      const title = () => siteTitle(card.plots.map((p) => p.id));
      /** Which project was changed, because several may be open or named in one conversation. */
      const whose = () => { const site = title(); return ` (${[project.name?.trim(), site[0]!.toLowerCase() + site.slice(1)].filter(Boolean).join(", ")})`; };
      let project: Project = await loadProject(plot);
      const limits = () => limitsNow(project.zoning, card);
      const show = () => writer.write({
        type: "data-parcel", id: `parcel-${plot}`,
        data: { parcelId: plot, ...(card.plots.length > 1 && { plots: card.plots.map((p) => p.id) }), area: card.measurements.area, zone: (card.localPlan?.zone || card.generalPlan?.symbol) ?? null, variants: project.variants.length, zoningRead: !!limits(), zoningConfirmed: !!limits()?.confirmed },
      });
      const before = seen(project);
      let noted = false;
      noteChange = async () => {
        if (noted || isDeepStrictEqual(seen(await loadProject(plot)), before)) return;
        noted = true;
        writer.write({ type: "data-artifact", data: { kind: "parcel", key: plot, name: card.plots.length > 1 ? `${title()}, ${card.region}` : title() } });
      };
      /** Makes the plots one site, and says so. The answer is null when it was said why not, or when the person has to decide first. */
      const joinPlots = async (plots: string[], wish: string, { worded, asks = false }: { worded: boolean; asks?: boolean }): Promise<true | null> => {
        const now = plotsOf(project);
        if (now.length === plots.length && now.every((p) => plots.includes(p))) return true;
        status(say("Sprawdzam, czy działki się stykają.", "Checking that the plots touch."));
        const began = performance.now();
        try {
          const sure = pressed?.sure || (!asks && !project.variants.length && (worded || now.every((p) => plots.includes(p))));
          const changed = await changeSite(plot, plots, project.version ?? "", !sure);
          const numbers = plotNumbers(plots).join(", ");
          if (!sure) {
            show();
            const { outside, zone } = changed;
            choose([{ label: plots.length > 1 ? say("Zmień działki terenu", "Change the plots of the site") : say(`Zostaw tylko ${numbers}`, `Keep only ${numbers}`), send: inSpoken(siteWords(plots, true, wish)) }]);
            const can = () => !asks ? "" : now.every((p) => plots.includes(p)) ? say("Tak, te działki się stykają, więc mogę je liczyć jako jeden teren. Nie sprawdzam, czyje są, i nie jest to ich formalne połączenie w urzędzie. ", "Yes, these plots touch, so I can count them as one site. I do not check who owns them, and this does not merge them formally at the office. ")
              : say("Tak, mogę zmienić działki tego terenu. ", "Yes, I can change the plots of this site. ");
            reply(() => `${intro()}${can()}${project.variants.length ? say(`Ten projekt ma już ułożone warianty. Po zmianie obejmie działki: ${numbers}. Warianty zostaną, ale reguły policzę od nowa.`, `This project already has variants. After the change it will have the plots: ${numbers}. The variants stay, but the rules will be counted again.`) : say(`Ten projekt ma teraz działki: ${plotNumbers(now).join(", ")}. Po zmianie obejmie: ${numbers}.`, `This project now has the plots: ${plotNumbers(now).join(", ")}. After the change it will have: ${numbers}.`)}${outside.length ? ` ${say(`Poza terenem znajdą się: ${outside.join(", ")}.`, `These will be outside the site: ${outside.join(", ")}.`)}` : ""}${zone ? ` ${say("Zmienią się też parametry planu do zatwierdzenia.", "The parameters of the plan will also have to be confirmed again.")}` : ""} ${say("Zmienić?", "Change it?")}`);
            return null;
          }
          card = changed.card;
          project = changed.project;
          live({ title: say("Działki terenu", "Plots of the site"), detail: numbers, path: ["chat", "patchProject", "store", "patchProject", "chat"], ms: Math.round(performance.now() - began) });
          const start = intro;
          intro = () => `${start()}${plots.length > 1 ? `${say(`Połączyłem w jeden teren działki ${plotNumbers(plots).join(", ")}.`, `I joined the plots ${plotNumbers(plots).join(", ")} into one site.`)} ${ONE_SITE()}` : say(`Teren to teraz tylko działka ${plot}.`, `The site is now only plot ${plot}.`)} `;
          if (plots.length > now.length) choose([{ label: say(`Tylko działka ${plotNumbers([plot])[0]}`, `Only plot ${plotNumbers([plot])[0]}`), send: inSpoken(siteWords(now, false)) }]);
          return true;
        } catch (error) {
          if (!(error instanceof SiteRefused || error instanceof ParcelNotFound)) throw error;
          if (!named) show();
          const reason = error.message;
          const { between } = error instanceof SiteRefused ? error : {};
          if (between) choose([{ label: say(`Dodaj też ${plotNumbers([between])[0]}`, `Add ${plotNumbers([between])[0]} too`), send: inSpoken(siteWords([...plots, between], false, wish)) }]);
          if (named) choose(plots.map((p) => ({ label: say(`Działka ${plotNumbers([p])[0]}`, `Plot ${plotNumbers([p])[0]}`), send: wish ? `${p}: ${wish}` : inSpoken(showWords(p)) })));
          reply(() => `${intro()}${sameLanguage ? reason : say("Tych działek nie można połączyć w jeden teren.", "These plots cannot be one site.")}${named ? ` ${say("Którą otworzyć osobno?", "Which one shall I open alone?")}` : ""}`);
          return null;
        }
      };
      if (site && !(await joinPlots(site, withoutParcels(text).replace(/^[\s,:.]+/, "").trim(), { worded: !!pressed }))) return;
      show();

      const carried = button ? buttonWish(text) : "";
      if (button) {
        if (carried) status(say("Sprawdzam, czego dotyczy wiadomość.", "Checking what the message is about."));
        const skill = carried ? (await command(plot, carried, selected, signal, live, true)).skill : null;
        read = { action: button, skill, variant: null, answer: "" };
      }
      else if (!read) {
        status(say("Sprawdzam, czego dotyczy wiadomość.", "Checking what the message is about."));
        read = await command(plot, text, selected, signal, live, named);
      }
      if (read.action === "site") {
        const now = plotsOf(project);
        const find = (number: string) => PARCEL_ID.test(number) ? number : [...now, ...card.around.map((p) => p.id)].find((p) => p.endsWith(`.${number}`)) ?? `${precinctOf(plot)}.${number}`;
        const gone = (read.remove ?? []).map(find);
        const wanted = [...new Set([...now.filter((p) => !gone.includes(p)), ...(read.add ?? []).map(find)])];
        if (wanted.length === now.length && wanted.every((p) => now.includes(p))) {
          return reply(() => intro() + (read!.add?.length || gone.length ? say("Teren ma już takie działki.", "The site already has these plots.") : `${read!.asks ? say("Działki, które się stykają, mogę liczyć jako jeden teren. ", "I can count plots that touch as one site. ") : ""}${say("Napisz numer działki, którą mam dodać albo odłączyć.", "Write the number of the plot to add or to take out.")}`) + ` ${title()}.`);
        }
        if (!(await joinPlots(wanted, "", { worded: true, asks: read.asks }))) return;
        show();
        await noteChange();
        read = ONLY_SHOW;
      }
      if (read.action === "question") {
        const { answer } = read;
        return reply(() => intro() + answer);
      }
      if (read.action === "show" || read.action === "find")
        return reply(() => `${intro() || `${title()}: `}${num(card.measurements.area, 0)} m², ${say("obwód", "perimeter")} ${num(card.measurements.perimeter)} m. ${project.variants.length ? say(`Ma już ułożone warianty: ${project.variants.length}. Napisz, co w nich zmienić.`, `It already has variants: ${project.variants.length}. Write what to change in them.`) : say("Napisz, co ma na niej powstać.", "Write what to put on it.")}`);

      const readPlan = async () => {
        status(say("Czytam plan i wyciągam z niego parametry.", "Reading the plan and taking its parameters."));
        const { notice, ...saved } = await readZoning(plot, signal, live);
        project = saved;
        // The zone may have just been read from the drawing.
        card = (await loadCard(plot)).card;
        return !notice;
      };
      const askToConfirm = () => {
        choose([{ label: say("Zatwierdzone, ułóż warianty", "Confirmed, lay out variants"), send: inSpoken(BUTTONS.layout) }]);
        return reply(() => intro() + say(`Parametry planu zmieniły się w trakcie mojej pracy, więc zostawiam Twoje. Zatwierdź je w zakładce „${planTab}” i wyślij wiadomość ponownie.`, `The parameters of the plan changed while I was working, so yours stay. Confirm them in the “${planTab}” tab and send the message again.`));
      };
      if (read.action === "zoning") {
        const kept = !(await readPlan());
        show();
        if (kept) return askToConfirm();
        choose([{ label: say("Ułóż warianty", "Lay out variants"), send: inSpoken(BUTTONS.layout) }]);
        const { origin, unread } = project.zoning!;
        return reply(() => intro() + (origin === "local-plan" ? say(`Odczytałem parametry planu${whose()}. Są w oknie działki, każdy z cytatem.`, `I have read the parameters of the plan${whose()}. They are in the plot window, each with a quote.`)
          : `${unread ? `${saidUnread(unread)}.` : card.localPlan ? say("Nie odczytałem planu miejscowego, bo rejestr nie podaje tu symbolu strefy i nie udało się go odczytać z rysunku. Odczytaj go sam z rysunku planu i wpisz w zakładce „Plan”.", "I have not read the local plan, because the register does not give the zone symbol here and it could not be read from the drawing. Read it yourself from the drawing of the plan and type it in the “Plan” tab.") : say("Nie znam tu planu miejscowego.", "I know of no local plan here.")} ${card.generalPlan ? say(`W oknie działki są wartości z planu ogólnego${whose()}.`, `The panel shows the values of the general plan${whose()}.`) : say(`Limity możesz wpisać sam w zakładce „Plan”${whose()}.`, `You can type the limits yourself in the “Plan” tab${whose()}.`)}`));
      }

      if (read.action === "layout") {
        const replaced = wantsReplaced(text);
        const wish = button ? carried : withoutAgain(withoutParcels(text).replace(/^[\s,:.]+/, ""));
        const wouldLose = () => !replaced && project.variants.some((v) => v.edited);
        const askFirst = () => {
          choose([{ label: say("Ułóż od nowa i zastąp obecne", "Lay out from scratch and replace the present ones"), send: button ? inSpoken(BUTTONS.again) : `${inSpoken(BUTTONS.again)}: ${wish}` }]);
          return reply(() => intro() + say("W wariantach są Twoje ręczne zmiany, a nowe układanie je skasuje. Mam układać od nowa? Możesz też opisać zmianę w obecnym wariancie.", "The variants hold changes that you made by hand, and a new layout will delete them. Shall I lay out from scratch? You can also describe a change in the present variant."));
        };
        if (wouldLose()) return askFirst();
        const wanted = read.skill;
        const changes = (now: Project): ProjectPatch => {
          const wishes = wish && !now.brief.wishes.includes(wish) ? [now.brief.wishes, wish].filter(Boolean).join("\n").slice(-MAX_WISHES) : now.brief.wishes;
          return { ...(wishes !== now.brief.wishes && { brief: { ...now.brief, wishes } }), ...(wanted && wanted !== now.skillId && { skillId: wanted, skillReason: say("Wybrane w czacie.", "Chosen in the chat."), variants: [] }) };
        };
        if (Object.keys(changes(project)).length) {
          const { variants } = project;
          project = await patchProject(plot, (now) => {
            const patch = changes(now);
            if (patch.variants && !isDeepStrictEqual(now.variants, variants)) throw new LayoutRefused(say("Warianty właśnie się zmieniły, więc zostają bez zmian. Wyślij wiadomość ponownie.", "The variants have just changed, so they stay as they are. Send the message again."));
            return patch;
          });
          live({ title: say("Zapis życzeń", "Saving the wishes"), path: ["chat", "patchProject", "store", "patchProject", "chat"], ms: null });
        }
        if (!project.skillId) {
          status(say("Dobieram rodzaj projektu.", "Choosing the kind of project."));
          project = await suggest(plot, signal, live);
        }
        const use = known.find((s) => s.id === project.skillId)?.rules.use;
        const garden = use === "garden";
        if (!garden && card.failed.includes("landUse") && !card.edges.some((e) => e.road)) {
          choose([{ label: say("Zjazd wskazany, ułóż warianty", "The access is marked, lay out variants"), send: inSpoken(BUTTONS.layout) }]);
          return reply(() => say(`${intro()}Zapisałem życzenia${whose()}, ale rejestry nie mówią tu, przy której granicy jest droga. Wskaż zjazd na rysunku: zakładka „${briefTab}”, przycisk „${pointButton}”.`, `${intro()}I have saved your wishes${whose()}, but the registers do not say here which boundary is by the road. Mark the access on the drawing: the “${briefTab}” tab, the button “${pointButton}”.`));
        }
        let accepted = () => "";
        if (!garden && !limits()?.confirmed) {
          const before = limits();
          const mine = (!!before && !before.toRead) || await readPlan();
          const seen = project.zoning;
          project = await patchProject(plot, (now) => (!mine || !now.zoning || !isDeepStrictEqual(now.zoning, seen) ? {} : { zoning: { ...limitsNow(now.zoning, card), area: mainArea(card), toRead: undefined, confirmed: true, acceptedBy: "agent" } }));
          if (!limits()?.confirmed) {
            show();
            return askToConfirm();
          }
          await noteChange();
          const zoning = project.zoning;
          if (zoning?.acceptedBy === "agent") live({ title: say("Agent przyjmuje parametry planu", "The agent accepts the parameters of the plan"), detail: say("Bez pytania. Możesz je sprawdzić i poprawić w oknie działki.", "Without asking. You can check and correct them in the plot window."), path: ["chat", "patchProject", "store", "patchProject", "chat"], ms: null });
          show();
          if (zoning?.acceptedBy === "agent") accepted = () => {
            const missing = (Object.keys(PARAMETERS) as ZoningKey[]).filter((key) => zoning.values[key] === null && key !== (use === "service" ? "parkingPerDwelling" : "parkingPer1000")).map((key) => inSpoken(PARAMETERS[key]).split(",")[0]);
            const source = zoning.origin === "local-plan" ? say("Parametry planu przyjąłem sam, bez Twojego sprawdzenia: masz je z cytatami w zakładce „Plan”.", "I accepted the parameters of the plan myself, without your check: they are in the “Plan” tab, with quotes.")
              : card.localPlan ? say(`Obowiązuje tu plan miejscowy, ale nie odczytałem z niego liczb. ${zoning.unread ? `${saidUnread(zoning.unread)}.` : "Symbolu strefy nie ma w rejestrze ani nie udało się go odczytać z rysunku: odczytaj go sam z rysunku planu i wpisz w zakładce „Plan”."} Układ powstał ${card.generalPlan ? "na wartościach z planu ogólnego" : "bez limitów zabudowy"}.`, `A local plan is in force here, but I have not read its figures. ${zoning.unread ? `${saidUnread(zoning.unread)}.` : "The zone symbol is not in the register and could not be read from the drawing: read it yourself from the drawing of the plan and type it in the “Plan” tab."} The layout was made ${card.generalPlan ? "with the values of the general plan" : "without limits for building"}.`)
                : card.generalPlan ? say("Parametry wziąłem z planu ogólnego i przyjąłem sam, bez Twojego sprawdzenia.", "I took the parameters from the general plan and accepted them myself, without your check.") : say("Nie ma tu danych o limitach zabudowy, więc układ ich nie uwzględnia.", "There is no data about limits for building here, so the layout does not consider them.");
            return ` ${source}${missing.length ? say(` Nie znalazłem w planie: ${missing.join(", ")}.`, ` I did not find in the plan: ${missing.join(", ")}.`) : ""}`;
          };
        }
        // Reading the plan can take minutes, in which the person may have worked on the drawing.
        project = await loadProject(plot);
        if (wouldLose()) return askFirst();
        status(say("Układam warianty i sprawdzam je z regułami. To może potrwać kilka minut.", "Laying out variants and checking them against the rules. This can take a few minutes."));
        const { notice, ...made } = await generateLayouts(plot, signal, live);
        project = made;
        show();
        const lost = known.find((s) => s.id === project.skillId)?.variants.filter((v) => !project.variants.some((p) => p.layout.name === v.name)) ?? [];
        if (notice && !sameLanguage) live({ title: say("Nie wszystkie warianty powstały", "Not every variant was made"), detail: notice, path: ["runLayout", "chat"], ms: null, tone: "error" });
        const names = () => project.variants.map((v) => `**${shownName(v.layout.name)}**`).join(", ");
        const missed = () => (sameLanguage ? notice : lost.map((v) => say(`Nie powstał wariant „${shownName(v.name)}”.`, `The variant “${shownName(v.name)}” was not made.`)).join(" "));
        // Only in a garden, where the reasons say which plants were not on the list and what to check.
        const about = garden ? project.variants.map((v) => ({ name: shownName(v.layout.name), layout: v.layout })).filter((v) => replyLanguage(v.layout.rationale) === language) : [];
        const why = await withCatalogue(async () => reasons(about));
        return reply(() => `${intro()}${say(`Gotowe warianty${whose()}: ${names()}. Obejrzysz je w oknie działki.`, `Variants ready${whose()}: ${names()}. You can see them in the plot window.`)}${accepted()}${notice ? ` ${missed()}` : ""}${why && `\n\n${why}`}`);
      }

      const index = read.variant ?? Math.min(selected, project.variants.length - 1);
      const { layout: old, base } = project.variants[index]!;
      status(say(`Poprawiam wariant „${shownName(old.name)}”. To może potrwać kilka minut.`, `Changing the variant “${shownName(old.name)}”. This can take a few minutes.`));
      const { notice: _, ...revised } = await reviseLayout(plot, index, text.slice(0, MAX_REQUEST), signal, live);
      project = revised;
      show();
      const { layout } = project.variants[index]!;
      const design = await withCatalogue(async () => designText(layout));
      reply(() => `${intro()}${isDeepStrictEqual(layout.elements, old.elements) ? say(`Rysunek wariantu „${shownName(layout.name)}”${whose()} zostaje bez zmian.`, `The drawing of the variant “${shownName(layout.name)}”${whose()} stays as it was.`) : say(`Zmieniłem wariant „${shownName(layout.name)}”${whose()}.`, `I have changed the variant “${shownName(layout.name)}”${whose()}.`)} ${[takenBack(editsSince(base, old.elements), layout.elements, old.elements), design].filter(Boolean).join(" ")}`);
    }, (waits) => writer.write({ type: "data-status", data: { text: waits ? say("Czekam na wolny model.", "Waiting for a free model.") : doing }, transient: true })).finally(() => noteChange().catch((error: unknown) => console.error("The change of the plot was not noted:", error)))),
  });
}
