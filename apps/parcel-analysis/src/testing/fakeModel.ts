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
  "Najwyżej 2 kondygnacje nadziemne.": "No more than 2 storeys above ground.", "Dachy strome, co najmniej dwuspadowe.": "Steep roofs with at least two slopes.",
  "Dojazd od ul. Sierakowskiej lub Osowskiej.": "Access from Sierakowska or Osowska Street.",
  "Wody opadowe trzeba w miarę możliwości wprowadzać do gruntu i zatrzymywać na działce.": "Rainwater has to soak into the ground and be kept on the plot as far as possible.",
  "Dojazd od ul. Radosnej (4KDD).": "Access from Radosna Street (4KDD).", "Nowe garaże i budynki gospodarcze do 4 m wysokości.": "New garages and outbuildings up to 4 m high.",
  "Działka leży w otulinie parku krajobrazowego „Puszcza Bukowa”, którego plan ochrony trzeba sprawdzić.": "The plot lies in the buffer zone of the landscape park “Puszcza Bukowa”, whose protection plan has to be checked.",
  "Mieszkanie tylko razem z budynkiem usługowym, a w pasie izolacyjnym od cmentarza wcale.": "A flat only together with a service building, and none in the strip that separates the cemetery.",
  "Do miejsc postojowych dochodzi jedno dla osób z kartą parkingową na każde 500 m² powierzchni użytkowej.": "One more parking space for people with a disabled parking card for every 500 m² of usable area.",
  "Trzeba posadzić pas zieleni chroniącej od wiatru, według rysunku planu.": "A belt of green that protects from the wind has to be planted, as on the drawing of the plan.",
  "Dojazd od drogi wewnętrznej D.W.1612.KDW lub ul. Urodzajnej.": "Access from the internal road D.W.1612.KDW or Urodzajna Street.",
};
const word = (text: string) => (spoken() === "en" ? ENGLISH[text] ?? text : text);
const worded = <T extends { label: string }>(elements: T[]): T[] =>
  elements.map((e) => ({ ...e, label: word(e.label) }));

/**
 * Answers from saved files, for tests and for a walk through the app without a key. The second variant starts with
 * a building pushed over the boundary, so the correction loop runs.
 */
export const fakeCall: ModelCall = async ({ prompt, schema }) => {
  const answer = (value: unknown) => ({ value: schema.parse(value), usage: { input: 1000, output: 500 } });
  if (prompt.startsWith("<document>")) {
    const unit = /(\d{6}_\d)/.exec(prompt)?.[1] ?? null;
    const precinct = /obręb (?:(\d{1,4})(?!\d) ?)?(\p{Lu}\p{L}+)?/u.exec(prompt);
    return answer({
      plots: [...prompt.matchAll(/działka (?:nr )?(\d+(?:\/\d+)?)/g)].map(([, number]) => ({ unit, precinctNumber: precinct?.[1] ?? null, precinctName: precinct?.[2] ?? null, sheet: null, number })),
      municipality: null, town: /miejscowość (\p{Lu}\p{L}+)/u.exec(prompt)?.[1] ?? null, street: null, building: null,
    });
  }
  if (prompt.startsWith("<place>")) {
    const plot = englishPlot(prompt.replace(/<\/?place>/g, "").trim());
    if (plot) return answer({ street: null, number: null, others: [], onlyPlace: true, ...plot });
    const list = /działki (\d+(?:\/\d+)?(?:(?:, | i )\d+(?:\/\d+)?)*)(?:, obręb ([^,\n]+?), (\p{Lu}\p{L}+))?/u.exec(prompt);
    if (list) {
      const [first, ...others] = list[1]!.split(/, | i /).filter(Boolean);
      return answer({ city: list[3] ?? null, street: null, number: null, precinct: list[2] ?? null, plot: first, others, onlyPlace: true });
    }
    const [, city, street, number] = /(?:(?:^|\s)(?:w|in|at)|(?:plot|address):) (\p{Lu}\p{L}+)(?:, (\p{Lu}\p{L}+)(?: (\d+))?)?/u.exec(prompt) ?? [];
    return answer({ city: city ?? null, street: street ?? null, number: number ?? null, precinct: null, plot: null, others: [], onlyPlace: !/dom|ogr[oó]d|house|garden/i.test(prompt) });
  }
  if (prompt.startsWith("<plot>")) {
    const message = /<message>\n([\s\S]*)\n<\/message>/.exec(prompt)![1]!;
    const some = !prompt.includes("Layouts: none yet");
    const asked = /^(?:czy mogę (połączyć|odłączyć)|can i (join|detach)) (?:.*\s)?(\S+)\?$/iu.exec(message);
    if (asked) {
      const out = /^(odłączyć|detach)$/i.test(asked[1] ?? asked[2]!);
      return answer({ action: "site", skill: null, variant: null, answer: null, add: out ? [] : [asked[3]], remove: out ? [asked[3]] : [], asks: true });
    }
    const site = /^(dodaj|odłącz|add|detach) (?:działk\p{L}+|plots?) (.+)$/iu.exec(message);
    if (site) {
      const plots = site[2]!.split(/, | i | and /);
      const add = /^(dodaj|add)$/i.test(site[1]!);
      return answer({ action: "site", skill: null, variant: null, answer: null, add: add ? plots : [], remove: add ? [] : plots, asks: false });
    }
    const action = /^pokaż działki/i.test(message) && !prompt.includes("already open") ? "find" : /inn[aą] działk|(?:another|different) plot/i.test(message) && !prompt.includes("already open") ? "find" : /\?\s*$/.test(message) ? "question" : /ułóż|zaprojektuj|warianty|lay out|design|variants/i.test(message) || !some ? "layout" : "revise";
    const skill = /ogr[oó]d|garden/i.test(message) ? "garden" : /bliźnia|semi-detached/i.test(message) ? "semi-detached-house" : /dom|house/i.test(message) ? "detached-house" : null;
    return answer({ action, skill, add: [], remove: [], asks: false, variant: /drugi|second/i.test(message) ? 2 : null, answer: action === "question" ? sayIn(replyLanguage(message))("Odpowiedź testowa, bez modelu.", "A test answer, without a model.") : null });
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
    const heard = { language: spoken(), ground: null, safeFor: [], wanted: [], takenOut: null, missing: /magnoli/i.test(prompt) ? [{ asked: "magnolia", instead: "cherry" }] : [] };
    if (prompt.includes("<edits>") && current) return answer({ ...heard, rationale: sayTo("Ogród dopasowany do zmian z rysunku.", "The garden is fitted to the changes on the drawing."), elements: JSON.parse(current) });
    const saved = read("gardens/326201_1.2010.9-36.json") as { rationale: string; elements: { label: string; item: string | null }[] };
    const garden = { ...heard, rationale: sayTo(saved.rationale, "The entrance, the path, the terrace and the gazebo lie in one line along the side boundary, so the rest of the plot is one simple lawn. Check the boundaries, the access and the slope on site."), elements: worded(saved.elements) };
    return answer(prompt.includes("<request>") ? { ...garden, elements: garden.elements.filter((e) => e.item !== "grill") } : garden);
  }
  const area = /area ([\d.]+) m2/.exec(prompt)?.[1];
  const files: Record<string, string> = { "2389.8": "2010.9-36", "1039": "4119.16-9", "3290": "4209.93-7", "1489.9": "4114.111-4", "2077": "4119.16-9+16-10" };
  const name = files[area ?? ""];
  if (!name) throw new Error(say("Model testowy zna tylko działki demo.", "The test model knows only the demo plots."));
  const variants = read(`layouts/326201_1.${name}.json`) as LayoutElement[][];
  const second = /Variant: Więcej zieleni/.test(prompt);
  let elements = worded(variants[second ? 1 : 0]!);
  if (second && !prompt.includes("It breaks these rules") && !prompt.includes("<request>"))
    elements = elements.map((e) => (e.kind === "building" ? { ...e, x: e.x + 25 } : e));
  if (prompt.includes("<request>")) elements = elements.map((e) => (e.kind === "terrace" ? { ...e, width: e.width - 1, label: `${e.label} (${say("mniejszy", "smaller")})` } : e));
  return answer({ rationale: sayTo("Budynek stoi przy linii zabudowy, a ogród zostaje jedną częścią. To odpowiedź zapisana w plikach testowych.", "The building stands at the building line, and the garden stays in one piece. This answer is saved in test files."), elements });
};
