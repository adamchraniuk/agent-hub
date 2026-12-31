import { isDeepStrictEqual } from "node:util";
import { inSpoken, say, spoken } from "language";
import { inLanguage } from "language/server";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { z } from "zod";
import { BUTTONS, buttonWish, type Command, fromButton, showWords, wantsReplaced, withoutAgain } from "../agent/command";
import { hubSkills, withHubSkills } from "agent-models/skills";
import type { Note, Step } from "../flow/trace";
import type { FilePlace } from "../agent/document";
import type { Point } from "../geo/polygon";
import { designText, poisonText } from "../garden/designText";
import { coordinates } from "../locate";
import { editsSince, takenBack } from "../edits";
import { variantName } from "../names";
import { PARCEL_IN_TEXT } from "../parcelId";
import type { Project, ProjectPatch } from "../project";
import { FILES } from "../server/messageFiles";
import { asTask } from "../server/gate";
import { shownError } from "../server/respond";
import { command, generateLayouts, LayoutRefused, loadCard, locate, locateFiles, loadProject, patchProject, readZoning, reviseLayout, suggest } from "../server/service";
import { withCatalogue } from "../server/store";
import { loadSkills } from "../skills";
import { replyLanguage } from "../textLanguage";
import type { Layout, ZoningKey } from "../types";
import { num, PARAMETERS } from "./facts";

const MAX_REQUEST = 1000;
const MAX_WISHES = 1500;

export const chatRequest = z.strictObject({
  /** Empty when the message has only files. */
  text: z.string().trim().max(4000),
  files: z.array(z.object({ id: z.string().max(200), name: z.string().max(255) })).max(FILES.atOnce, { error: () => say(`Najwyżej ${FILES.atOnce} pliki naraz.`, `At most ${FILES.atOnce} files at once.`) }).default([]),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.object({ parcelId: z.string().max(60) }).nullable(),
  /** The layout that is open in the editor. */
  selected: z.number().int().min(0).max(10).optional(),
  /** The key of the Artifact that the last card is. */
  artifact: z.string().max(200).optional(),
  skills: hubSkills,
}).refine(({ text, files }) => text || files.length, { error: () => say("Wiadomość jest pusta.", "The message is empty.") });
export interface ParcelCardData {
  parcelId: string;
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
export function chatTurn({ text, files, last, selected = 0, skills: fromHub }: z.infer<typeof chatRequest>, signal: AbortSignal): ReadableStream<Chunk> {
  let doing = say("Pracuję.", "Working.");
  let noteChange = async () => {};
  return createUIMessageStream<ChatMessage>({
    onError: shownError,
    execute: ({ writer }) => withHubSkills(fromHub, () => asTask(async () => {
      const status = (words: string) => {
        doing = words;
        writer.write({ type: "data-status", data: { text: words }, transient: true });
      };
      const live: Note = (step) => writer.write({ type: "data-step", data: step, transient: true });
      const language = replyLanguage(withoutAgain(text) || text);
      const sameLanguage = language === spoken();
      /** The whole reply is in the language of the message, and everything around it in that of the screen. */
      const reply = (words: () => string) => {
        const textId = generateId();
        writer.write({ type: "text-start", id: textId });
        writer.write({ type: "text-delta", id: textId, delta: inLanguage(language, words) });
        writer.write({ type: "text-end", id: textId });
      };
      const choose = (data: { label: string; send: string }[]) => writer.write({ type: "data-choices", data });

      let id = PARCEL_IN_TEXT.exec(text)?.[0] ?? (coordinates(text) ? undefined : last?.parcelId);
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
        if (found.places.length !== 1 || (missing.length && text)) {
          if (found.places.length) {
            choose(found.places.map((p) => ({ label: inSpoken(p.label), send: text ? `${p.id}: ${text}` : inSpoken(showWords(p.id)) })));
            return reply(() => `${said()}${absent()} ${say("O którą działkę chodzi?", "Which plot do you mean?")}`);
          }
          writer.write({ type: "data-map", data: found.area ? { ...found.area, label: inSpoken(found.area.label) } : { label: "", at: null, zoom: 6 } });
          return reply(() => `${said() || say("Nie znalazłem w pliku numeru działki ani jej adresu.", "I found no plot number and no address of the plot in the file.")} ${found.problem[spoken()]} ${say("Wskaż działkę na mapie albo napisz jej numer z obrębem i miejscowością.", "Point to the plot on the map, or write its number with the precinct and the town.")}`.replace(/ {2,}/g, " "));
        }
        const [place] = found.places;
        id = place!.id;
        intro = () => `${said()}${absent()} ${say(`W rejestrze to ${place!.id}, ${place!.where.pl}. Sprawdź, czy to ta działka.`, `In the register it is ${place!.id}, ${place!.where.en}. Check that it is the right one.`)} `;
        named = true;
        if (!text) read = { action: "show", skill: null, variant: null, answer: "" };
      }
      const button = id && !files.length ? fromButton(text, id) : null;
      if (id && !button && !read) {
        status(say("Sprawdzam, czego dotyczy wiadomość.", "Checking what the message is about."));
        read = await command(id, text, selected, signal, live, named);
      }
      if (!id || (read?.action === "find" && !named && !PARCEL_IN_TEXT.test(text))) {
        status(say("Szukam działki.", "Looking for the plot."));
        const found = await locate(text, { signal, live });
        if (found.places.length !== 1) {
          if (found.places.length) {
            choose(found.places.map((p) => ({ label: inSpoken(p.label), send: inSpoken(showWords(p.id)) })));
            return reply(() => say("Pasuje kilka działek. O którą chodzi?", "Several plots match. Which one do you mean?"));
          }
          writer.write({ type: "data-map", data: found.area ? { ...found.area, label: inSpoken(found.area.label) } : { label: "", at: null, zoom: 6 } });
          return reply(() => found.area ? say(`${found.problem.pl} Pokazuję na mapie: ${found.area.label.pl}. Kliknij swoją działkę.`, `${found.problem.en} The map shows: ${found.area.label.en}. Click your plot.`) : say(`${found.problem.pl || "O którą działkę chodzi?"} Podaj adres z miejscowością, współrzędne albo obręb i numer działki. Możesz też wskazać działkę na mapie.`, `${found.problem.en || "Which plot do you mean?"} Give an address with the town, coordinates, or the precinct and number of the plot. You can also point to the plot on the map.`));
        }
        const [place] = found.places;
        id = place!.id;
        intro = () => say(`${place!.label.pl}: to działka ${place!.id}, ${place!.where.pl}. `, `${place!.label.en}: this is plot ${place!.id}, ${place!.where.en}. `);
        named = true;
        read = found.onlyPlace ? { action: "show", skill: null, variant: null, answer: "" } : null;
      }

      const started = performance.now();
      const { card } = await loadCard(id);
      live({ title: say("Karta działki", "Plot card"), detail: say("Wymiary liczy kod.", "Code computes the dimensions."), path: ["hub", "chat", "loadCard", "cache", "loadCard", "chat"], ms: Math.round(performance.now() - started) });
      const plot = id;
      let project: Project = await loadProject(plot);
      const show = () => writer.write({
        type: "data-parcel", id: `parcel-${plot}`,
        data: { parcelId: plot, area: card.measurements.area, zone: (card.localPlan?.zone || card.generalPlan?.symbol) ?? null, variants: project.variants.length, zoningRead: !!project.zoning, zoningConfirmed: !!project.zoning?.confirmed },
      });
      show();
      const before = seen(project);
      let noted = false;
      noteChange = async () => {
        if (noted || isDeepStrictEqual(seen(await loadProject(plot)), before)) return;
        noted = true;
        writer.write({ type: "data-artifact", data: { kind: "parcel", key: plot, name: say(`Działka ${plot}`, `Plot ${plot}`) } });
      };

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
      if (read.action === "question") {
        const { answer } = read;
        return reply(() => intro() + answer);
      }
      if (read.action === "show" || read.action === "find")
        return reply(() => `${intro() || say(`Działka ${plot}: `, `Plot ${plot}: `)}${num(card.measurements.area, 0)} m², ${say("obwód", "perimeter")} ${num(card.measurements.perimeter)} m. ${project.variants.length ? say(`Ma już ułożone warianty: ${project.variants.length}. Napisz, co w nich zmienić.`, `It already has variants: ${project.variants.length}. Write what to change in them.`) : say("Napisz, co ma na niej powstać.", "Write what to put on it.")}`);

      const readPlan = async () => {
        status(say("Czytam plan i wyciągam z niego parametry.", "Reading the plan and taking its parameters."));
        const { notice, ...saved } = await readZoning(plot, signal, live);
        project = saved;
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
        return reply(() => intro() + (origin === "local-plan" ? say("Odczytałem parametry planu. Są w oknie działki, każdy z cytatem.", "I have read the parameters of the plan. They are in the plot window, each with a quote.")
          : `${unread ? `${saidUnread(unread)}.` : card.localPlan ? say("Nie odczytałem planu miejscowego, bo rejestr nie podaje tu symbolu strefy i nie udało się go odczytać z rysunku. Odczytaj go sam z rysunku planu i wpisz w zakładce „Plan”.", "I have not read the local plan, because the register does not give the zone symbol here and it could not be read from the drawing. Read it yourself from the drawing of the plan and type it in the “Plan” tab.") : say("Nie znam tu planu miejscowego.", "I know of no local plan here.")} ${card.generalPlan ? say("W oknie działki są wartości z planu ogólnego.", "The panel shows the values of the general plan.") : say("Limity możesz wpisać sam w zakładce „Plan”.", "You can type the limits yourself in the “Plan” tab.")}`));
      }

      if (read.action === "layout") {
        const replaced = wantsReplaced(text);
        const wish = button ? carried : withoutAgain(text.replace(PARCEL_IN_TEXT, ""));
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
          return reply(() => say(`${intro()}Zapisałem życzenia, ale rejestry nie mówią tu, przy której granicy jest droga. Wskaż zjazd na rysunku: zakładka „${briefTab}”, przycisk „${pointButton}”.`, `${intro()}I have saved your wishes, but the registers do not say here which boundary is by the road. Mark the access on the drawing: the “${briefTab}” tab, the button “${pointButton}”.`));
        }
        let accepted = () => "";
        if (!garden && !project.zoning?.confirmed) {
          const mine = !!project.zoning || await readPlan();
          const seen = project.zoning;
          project = await patchProject(plot, (now) => (!mine || !now.zoning || !isDeepStrictEqual(now.zoning, seen) ? {} : { zoning: { ...now.zoning, confirmed: true, acceptedBy: "agent", rateUse: now.brief.buildingType.trim() } }));
          if (!project.zoning?.confirmed) {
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
        return reply(() => `${intro()}${say(`Gotowe warianty: ${names()}. Obejrzysz je w oknie działki.`, `Variants ready: ${names()}. You can see them in the plot window.`)}${accepted()}${notice ? ` ${missed()}` : ""}${why && `\n\n${why}`}`);
      }

      const index = read.variant ?? Math.min(selected, project.variants.length - 1);
      const { layout: old, base } = project.variants[index]!;
      status(say(`Poprawiam wariant „${shownName(old.name)}”. To może potrwać kilka minut.`, `Changing the variant “${shownName(old.name)}”. This can take a few minutes.`));
      const { notice: _, ...revised } = await reviseLayout(plot, index, text.slice(0, MAX_REQUEST), signal, live);
      project = revised;
      show();
      const { layout } = project.variants[index]!;
      const design = await withCatalogue(async () => designText(layout));
      reply(() => `${intro()}${isDeepStrictEqual(layout.elements, old.elements) ? say(`Rysunek wariantu „${shownName(layout.name)}” zostaje bez zmian.`, `The drawing of the variant “${shownName(layout.name)}” stays as it was.`) : say(`Zmieniłem wariant „${shownName(layout.name)}”.`, `I have changed the variant “${shownName(layout.name)}”.`)} ${[takenBack(editsSince(base, old.elements), layout.elements, old.elements), design].filter(Boolean).join(" ")}`);
    }, (waits) => writer.write({ type: "data-status", data: { text: waits ? say("Czekam na wolny model.", "Waiting for a free model.") : doing }, transient: true })).finally(() => noteChange().catch((error: unknown) => console.error("The change of the plot was not noted:", error)))),
  });
}
