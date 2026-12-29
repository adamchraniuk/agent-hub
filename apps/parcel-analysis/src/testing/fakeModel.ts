import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { say, sayIn, spoken } from "language";
import type { ModelCall } from "@/lib/agent/model";
import { englishPlot } from "@/lib/locate";
import { replyLanguage } from "@/lib/textLanguage";
import type { LayoutElement } from "@/lib/types";

const read = (path: string) => JSON.parse(readFileSync(join(process.cwd(), "fixtures", path), "utf8"));

const ENGLISH: Record<string, string> = {
  "Budynek bliźniaczy": "Semi-detached houses", "Budynek usługowy": "Service building", Dojazd: "Drive", Podjazd: "Driveway", Dojście: "Path", "Dojście A": "Path A", "Dojście B": "Path B", Dom: "House",
  Odpady: "Waste", Parking: "Parking", "Parking południowy": "South parking", "Parking północny": "North parking", Taras: "Terrace", "Taras A": "Terrace A", "Taras B": "Terrace B",
  "Ścieżka na taras": "Path to the terrace", Altana: "Gazebo", "Stół dla 6 osób": "Table for 6", "Kanapy ze stolikiem": "Sofas with a table", Świdośliwa: "Serviceberry", Palenisko: "Fire pit", Trampolina: "Trampoline",
  "Rabata boczna": "Side bed", "Rabata od drogi": "Bed by the road", "Rabata w głębi działki": "Bed at the back",
  "Berberys Thunberga 'Green Carpet'": "Japanese barberry 'Green Carpet'", "Bodziszek korzeniasty": "Bigroot geranium", "Dereń biały 'Sibirica Variegata'": "White dogwood 'Sibirica Variegata'", "Funkia Siebolda": "Siebold's hosta",
  "Hortensja bukietowa 'Limelight'": "Panicle hydrangea 'Limelight'", "Jeżówka purpurowa": "Purple coneflower", "Kocimiętka Faassena": "Faassen's catmint", "Miskant chiński 'Gracillimus'": "Chinese silver grass 'Gracillimus'",
  "Narecznica samcza": "Male fern", "Pęcherznica kalinolistna 'Diabolo'": "Ninebark 'Diabolo'", "Rozchodnik okazały 'Herbstfreude'": "Showy stonecrop 'Herbstfreude'", "Tawuła japońska 'Goldflame'": "Japanese spirea 'Goldflame'",
  "Tawuła szara 'Grefsheim'": "Grey spirea 'Grefsheim'", "Trzcinnik ostrokwiatowy 'Karl Foerster'": "Feather reed grass 'Karl Foerster'", "Trzmielina Fortune'a 'Emerald Gaiety'": "Wintercreeper 'Emerald Gaiety'", "Świdośliwa Lamarcka": "Juneberry",
  "Trzeba zachować pas ochronny od istniejących sieci, według rysunku planu.": "A protective strip along the existing networks has to stay, as on the drawing of the plan.", "Dojazd od ul. Cedrowej.": "Access from Cedrowa Street.",
  "Garaż tylko w bryle domu albo do niej dobudowany.": "A garage only inside the house or built onto it.", "Dojazd od przyległych dróg.": "Access from the adjoining roads.",
  "Dla zabudowy usługowej zabudowa może zająć do 40% działki, a zieleń co najmniej 30%.": "For services, buildings may take up to 40% of the plot, and the green area has to be at least 30%.",
  "Liczbę miejsc postojowych podaje § 62 pierwotnej uchwały, której ta zmiana planu nie powtarza.": "The number of parking spaces is in § 62 of the first resolution, which this change of the plan does not repeat.",
};
const word = (text: string) => (spoken() === "en" ? ENGLISH[text] ?? text : text);
const worded = <T extends { label: string; plants?: { name: string }[] | null }>(elements: T[]): T[] =>
  elements.map((e) => ({ ...e, label: word(e.label), ...(e.plants && { plants: e.plants.map((p) => ({ ...p, name: word(p.name) })) }) }));

/**
 * Answers from saved files, for tests and for a walk through the app without a key. The second variant starts with
 * a building pushed over the boundary, so the correction loop runs.
 */
export const fakeCall: ModelCall = async ({ prompt, schema }) => {
  const answer = (value: unknown) => ({ value: schema.parse(value), usage: { input: 1000, output: 500 } });
  if (prompt.startsWith("<place>")) {
    const plot = englishPlot(prompt.replace(/<\/?place>/g, "").trim());
    if (plot) return answer({ street: null, number: null, onlyPlace: true, ...plot });
    const [, city, street, number] = /(?:(?:^|\s)(?:w|in|at)|(?:plot|address):) (\p{Lu}\p{L}+)(?:, (\p{Lu}\p{L}+)(?: (\d+))?)?/u.exec(prompt) ?? [];
    return answer({ city: city ?? null, street: street ?? null, number: number ?? null, precinct: null, plot: null, onlyPlace: !/dom|ogr[oó]d|house|garden/i.test(prompt) });
  }
  if (prompt.startsWith("<plot>")) {
    const message = /<message>\n([\s\S]*)\n<\/message>/.exec(prompt)![1]!;
    const some = !prompt.includes("Layouts: none yet");
    const action = /inn[aą] działk|(?:another|different) plot/i.test(message) && !prompt.includes("already open") ? "find" : /\?\s*$/.test(message) ? "question" : /ułóż|zaprojektuj|warianty|lay out|design|variants/i.test(message) || !some ? "layout" : "revise";
    const skill = /ogr[oó]d|garden/i.test(message) ? "garden" : /bliźnia|semi-detached/i.test(message) ? "semi-detached-house" : /dom|house/i.test(message) ? "detached-house" : null;
    return answer({ action, skill, variant: /drugi|second/i.test(message) ? 2 : null, answer: action === "question" ? sayIn(replyLanguage(message))("Odpowiedź testowa, bez modelu.", "A test answer, without a model.") : null });
  }
  if (prompt.includes("<resolution>")) {
    const zone = /^Zone symbol: (\S+)/.exec(prompt)?.[1];
    const file = readdirSync(join(process.cwd(), "fixtures", "zoning")).find((f) => f.endsWith(`-${zone}.json`));
    const saved = file && (read(`zoning/${file}`) as { conditions: { text: string }[] });
    return answer(saved ? { ...saved, conditions: saved.conditions.map((c) => ({ ...c, text: word(c.text) })) } : { values: [], conditions: [], allowedBuildings: [] });
  }
  if (prompt.includes("\nSkills:\n")) {
    const ids = [...prompt.matchAll(/^- ([a-z-]+):/gm)].map((m) => m[1]!);
    const wanted = /bliźnia|semi-detached/i.test(prompt.split("Skills:")[0]!) ? "semi-detached-house" : ids[0]!;
    return answer({ skill: ids.includes(wanted) ? wanted : ids[0], reason: say("Pasuje do opisu i strefy.", "It fits the description and the zone.") });
  }
  const sayTo = sayIn(replyLanguage(/<request>([\s\S]*?)<\/request>/.exec(prompt)?.[1] ?? ""));
  if (prompt.startsWith("<garden>")) {
    const current = /The current layout:\n(\[.*\])$/m.exec(prompt)?.[1];
    if (prompt.includes("<edits>") && current) return answer({ rationale: sayTo("Ogród dopasowany do zmian z rysunku.", "The garden is fitted to the changes on the drawing."), elements: JSON.parse(current) });
    const saved = read("gardens/206101_1.0013.366-46.json") as { rationale: string; elements: { label: string; item: string | null; plants: { name: string }[] | null }[] };
    const garden = { rationale: sayTo(saved.rationale, "The entrance, the path, the terrace and the gazebo lie in one line along the side boundary, so the rest of the plot is one simple lawn. Check the boundaries, the access and the slope on site."), elements: worded(saved.elements) };
    return answer(prompt.includes("<request>") ? { ...garden, elements: garden.elements.filter((e) => e.item !== "grill") } : garden);
  }
  const area = /area ([\d.]+) m2/.exec(prompt)?.[1];
  const files: Record<string, string> = { "1911.8": "0013.366-46", "1225.6": "0002.506-19", "3574.5": "0018.71-6", "1529.3": "0014.1670-15" };
  const name = files[area ?? ""];
  if (!name) throw new Error(say("Model testowy zna tylko cztery działki demo.", "The test model knows only the four demo plots."));
  const variants = read(`layouts/206101_1.${name}.json`) as LayoutElement[][];
  const second = /Variant: Więcej zieleni/.test(prompt);
  let elements = worded(variants[second ? 1 : 0]!);
  if (second && !prompt.includes("It breaks these rules") && !prompt.includes("<request>"))
    elements = elements.map((e) => (e.kind === "building" ? { ...e, x: e.x + 25 } : e));
  if (prompt.includes("<request>")) elements = elements.map((e) => (e.kind === "terrace" ? { ...e, width: e.width - 1, label: `${e.label} (${say("mniejszy", "smaller")})` } : e));
  return answer({ rationale: sayTo("Budynek stoi przy linii zabudowy, a ogród zostaje jedną częścią. To odpowiedź zapisana w plikach testowych.", "The building stands at the building line, and the garden stays in one piece. This answer is saved in test files."), elements });
};
