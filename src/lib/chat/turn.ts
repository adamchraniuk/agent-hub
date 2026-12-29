import { isDeepStrictEqual } from "node:util";
import { createUIMessageStream, generateId, type InferUIMessageChunk, type UIMessage } from "ai";
import { z } from "zod";
import { BUTTONS, type Command, fromButton, wantsReplaced } from "../agent/command";
import { hubSkills, withHubSkills } from "../agent/hubSkills";
import type { Note, Step } from "../flow/trace";
import type { Point } from "../geo/polygon";
import { coordinates } from "../locate";
import { PARCEL_IN_TEXT } from "../parcelId";
import type { Project } from "../project";
import { shownError } from "../server/respond";
import { command, generateLayouts, loadCard, locate, loadProject, patchProject, readZoning, reviseLayout, suggest } from "../server/service";
import { loadSkills } from "../skills";
import type { ZoningKey } from "../types";
import { num, PARAMETERS } from "./facts";

const MAX_REQUEST = 1000;
const MAX_WISHES = 1500;

export const chatRequest = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  /** The data of the last card that this agent sent in the conversation. */
  last: z.object({ parcelId: z.string().max(60) }).nullable(),
  /** The layout that is open in the editor. */
  selected: z.number().int().min(0).max(10).optional(),
  skills: hubSkills,
});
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
export type ChatMessage = UIMessage<never, { status: { text: string }; step: Step; parcel: ParcelCardData; map: MapData; choices: { label: string; send: string }[] }>;
type Chunk = InferUIMessageChunk<ChatMessage>;

/** One answer in a chat about a plot. It uses the same functions as the editor, so both see the same project. */
export function chatTurn({ text, last, selected = 0, skills: fromHub }: z.infer<typeof chatRequest>, signal: AbortSignal): ReadableStream<Chunk> {
  return createUIMessageStream<ChatMessage>({
    onError: shownError,
    execute: ({ writer }) => withHubSkills(fromHub, async () => {
      const status = (words: string) => writer.write({ type: "data-status", data: { text: words }, transient: true });
      const live: Note = (step) => writer.write({ type: "data-step", data: step, transient: true });
      const say = (words: string) => {
        const textId = generateId();
        writer.write({ type: "text-start", id: textId });
        writer.write({ type: "text-delta", id: textId, delta: words });
        writer.write({ type: "text-end", id: textId });
      };
      const choose = (data: { label: string; send: string }[]) => writer.write({ type: "data-choices", data });

      let id = PARCEL_IN_TEXT.exec(text)?.[0] ?? (coordinates(text) ? undefined : last?.parcelId);
      let read: Command | null = null;
      let intro = "";
      const button = id ? fromButton(text, id) : null;
      if (id && !button) {
        status("Sprawdzam, czego dotyczy wiadomość.");
        read = await command(id, text, selected, signal, live);
      }
      if (!id || (read?.action === "find" && !PARCEL_IN_TEXT.test(text))) {
        status("Szukam działki.");
        const found = await locate(text, { signal, live });
        if (found.places.length !== 1) {
          if (found.places.length) {
            choose(found.places.map((p) => ({ label: p.label, send: `Pokaż działkę ${p.id}` })));
            return say("Pasuje kilka działek. O którą chodzi?");
          }
          writer.write({ type: "data-map", data: found.area ?? { label: "", at: null, zoom: 6 } });
          return say(found.area ? `${found.problem} Pokazuję na mapie: ${found.area.label}. Kliknij swoją działkę.` : `${found.problem || "O którą działkę chodzi?"} Podaj adres z miejscowością, współrzędne albo obręb i numer działki. Możesz też wskazać działkę na mapie.`);
        }
        const [place] = found.places;
        id = place!.id;
        intro = `${place!.label}: to działka ${id}, ${place!.where}. `;
        read = found.onlyPlace ? { action: "show", skill: null, variant: null, answer: "" } : null;
      }

      const started = performance.now();
      const { card } = await loadCard(id);
      live({ title: "Karta działki", detail: "Wymiary liczy kod.", path: ["hub", "chat", "loadCard", "cache", "loadCard", "chat"], ms: Math.round(performance.now() - started) });
      const plot = id;
      let project: Project = loadProject(plot);
      const show = () => writer.write({
        type: "data-parcel", id: `parcel-${plot}`,
        data: { parcelId: plot, area: card.measurements.area, zone: (card.localPlan?.zone || card.generalPlan?.symbol) ?? null, variants: project.variants.length, zoningRead: !!project.zoning, zoningConfirmed: !!project.zoning?.confirmed },
      });
      show();

      if (button) read = { action: button, skill: null, variant: null, answer: "" };
      else if (!read) {
        status("Sprawdzam, czego dotyczy wiadomość.");
        read = await command(plot, text, selected, signal, live, !!intro);
      }
      if (read.action === "question") return say(intro + read.answer);
      if (read.action === "show" || read.action === "find")
        return say(`${intro || `Działka ${plot}: `}${num(card.measurements.area, 0)} m², obwód ${num(card.measurements.perimeter)} m.${project.variants.length ? ` Ma już ułożone warianty: ${project.variants.length}. Napisz, co w nich zmienić.` : " Napisz, co ma na niej powstać."}`);

      const readPlan = async () => {
        status("Czytam plan i wyciągam z niego parametry.");
        project = await readZoning(plot, signal, live);
      };
      if (read.action === "zoning") {
        await readPlan();
        show();
        choose([{ label: "Ułóż warianty", send: BUTTONS.layout }]);
        const { origin, unread } = project.zoning!;
        return say(intro + (origin === "local-plan" ? "Odczytałem parametry planu. Są w panelu obok, każdy z cytatem."
          : `${unread ? `${unread}.` : (card.localPlan ? "Nie odczytałem planu miejscowego, bo publiczne usługi nie podają tu symbolu strefy. Odczytaj go z rysunku planu i wpisz w zakładce „Plan”." : "Nie znam tu planu miejscowego.")} ${card.generalPlan ? "W panelu są wartości z planu ogólnego." : "Limity możesz wpisać sam w zakładce „Plan”."}`));
      }

      if (read.action === "layout") {
        const replaced = wantsReplaced(text);
        const wish = text.replace(PARCEL_IN_TEXT, "").replace(new RegExp(`^${BUTTONS.again}:?`, "iu"), "").trim();
        const byHand = project.variants.some((v) => v.edited);
        if (byHand && !replaced) {
          choose([{ label: "Ułóż od nowa i zastąp obecne", send: button ? BUTTONS.again : `${BUTTONS.again}: ${wish}` }]);
          return say("W wariantach są Twoje ręczne zmiany, a nowe układanie je skasuje. Mam układać od nowa? Możesz też opisać zmianę w obecnym wariancie.");
        }
        const skills = await loadSkills();
        const wanted = read.skill;
        const wishes = !button && wish && !project.brief.wishes.includes(wish) ? [project.brief.wishes, wish].filter(Boolean).join("\n").slice(-MAX_WISHES) : project.brief.wishes;
        const changed = { ...(wishes !== project.brief.wishes && { brief: { ...project.brief, wishes } }), ...(wanted && wanted !== project.skillId && { skillId: wanted, skillReason: "Wybrane w czacie.", variants: [] }) };
        if (Object.keys(changed).length) {
          project = patchProject(plot, changed);
          live({ title: "Zapis życzeń", path: ["chat", "patchProject", "store", "patchProject", "chat"], ms: null });
        }
        if (!project.skillId) {
          status("Dobieram rodzaj projektu.");
          project = await suggest(plot, live);
        }
        const use = skills.find((s) => s.id === project.skillId)?.rules.use;
        const garden = use === "garden";
        if (!garden && card.failed.includes("landUse") && !card.edges.some((e) => e.road)) {
          choose([{ label: "Zjazd wskazany, ułóż warianty", send: BUTTONS.layout }]);
          return say(`${intro}Zapisałem życzenia, ale rejestry nie mówią tu, przy której granicy jest droga. Wskaż zjazd na rysunku: zakładka „Zamierzenie”, przycisk „Wskaż na rysunku”.`);
        }
        let accepted = "";
        if (!garden && !project.zoning?.confirmed) {
          if (!project.zoning) await readPlan();
          const zoning = project.zoning!;
          project = patchProject(plot, { zoning: { ...zoning, confirmed: true, acceptedBy: "agent", rateUse: project.brief.buildingType.trim() } });
          live({ title: "Agent przyjmuje parametry planu", detail: "Bez pytania. Możesz je sprawdzić i poprawić w panelu.", path: ["chat", "patchProject", "store", "patchProject", "chat"], ms: null });
          show();
          const missing = (Object.keys(PARAMETERS) as ZoningKey[]).filter((key) => zoning.values[key] === null && key !== (use === "service" ? "parkingPerDwelling" : "parkingPer1000")).map((key) => PARAMETERS[key].split(",")[0]);
          const source = zoning.origin === "local-plan" ? "Parametry planu przyjąłem sam, bez Twojego sprawdzenia: masz je z cytatami w zakładce „Plan”."
            : card.localPlan ? `Obowiązuje tu plan miejscowy, ale nie odczytałem z niego liczb. ${zoning.unread ? `${zoning.unread}.` : "Publiczne usługi nie podają symbolu strefy: odczytaj go z rysunku planu i wpisz w zakładce „Plan”."} Układ powstał ${card.generalPlan ? "na wartościach z planu ogólnego" : "bez limitów zabudowy"}.`
              : card.generalPlan ? "Parametry wziąłem z planu ogólnego i przyjąłem sam, bez Twojego sprawdzenia." : "Nie ma tu danych o limitach zabudowy, więc układ ich nie uwzględnia.";
          accepted = ` ${source}${missing.length ? ` Nie znalazłem w planie: ${missing.join(", ")}.` : ""}`;
        }
        status("Układam warianty i sprawdzam je z regułami. To może potrwać kilka minut.");
        const { notice, ...made } = await generateLayouts(plot, signal, live);
        project = made;
        show();
        return say(`${intro}Gotowe warianty: ${project.variants.map((v) => `**${v.layout.name}**`).join(", ")}. Obejrzysz je w panelu.${accepted}${notice ? ` ${notice}` : ""}`);
      }

      const index = read.variant ?? Math.min(selected, project.variants.length - 1);
      const before = project.variants[index]!.layout;
      status(`Poprawiam wariant „${before.name}”. To może potrwać kilka minut.`);
      project = await reviseLayout(plot, index, text.slice(0, MAX_REQUEST), signal, live);
      show();
      const { layout } = project.variants[index]!;
      say(`${isDeepStrictEqual(layout.elements, before.elements) ? `Rysunek wariantu „${layout.name}” zostaje bez zmian.` : `Zmieniłem wariant „${layout.name}”.`} ${layout.rationale}`);
    }),
  });
}
