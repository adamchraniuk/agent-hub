import type { Both } from "language";

/** A setting of a Shape: enough to check a value and to show it in a form. Lengths are in metres on a grown plant. */
export type Setting = { name: Both } & (
  | { kind: "number"; min: number; max: number; step: number; usual: number }
  | { kind: "yes-no"; usual: boolean }
  | { kind: "colour"; usual: string }
  | { kind: "choice"; options: Record<string, Both>; usual: string }
);
interface Described { name: Both; settings: Record<string, Setting> }

const count = (pl: string, en: string, min: number, max: number, usual: number) => ({ kind: "number", name: { pl, en }, min, max, step: 1, usual }) as const;
const amount = (pl: string, en: string, min: number, max: number, step: number, usual: number) => ({ kind: "number", name: { pl, en }, min, max, step, usual }) as const;
const yesNo = (pl: string, en: string, usual: boolean) => ({ kind: "yes-no", name: { pl, en }, usual }) as const;
const colour = (pl: string, en: string, usual: string) => ({ kind: "colour", name: { pl, en }, usual }) as const;
const choice = <const O extends Record<string, Both>>(pl: string, en: string, options: O, usual: keyof O & string) => ({ kind: "choice", name: { pl, en }, options, usual }) as const;

const leafOfShrub = (usual: "fine" | "oval" | "heart" | "lobed" | "paired" | "toothed") => choice("Kształt liści", "Shape of the leaves", {
  fine: { pl: "Drobne, wąskie", en: "Tiny and narrow" },
  oval: { pl: "Małe owalne", en: "Small oval" },
  toothed: { pl: "Owalne ząbkowane", en: "Oval with teeth" },
  heart: { pl: "Sercowate", en: "Heart-shaped" },
  lobed: { pl: "Trójklapowe", en: "With three lobes" },
  paired: { pl: "Zaostrzone, parami", en: "Pointed, in pairs" },
}, usual);

export const SHAPES = {
  tuft: {
    name: { pl: "Kępa źdźbeł", en: "Tuft of blades" },
    settings: {
      blades: count("Liczba długich źdźbeł", "Number of long blades", 20, 66, 66),
      bladeWidth: amount("Szerokość źdźbła (m)", "Width of a blade (m)", 0.004, 0.06, 0.001, 0.026),
      arch: amount("Przewieszanie (0 sztywne, 1 fontanna)", "Arching (0 stiff, 1 fountain)", 0, 1, 0.05, 0.85),
      plumes: count("Liczba kwiatostanów", "Number of plumes", 0, 15, 15),
      plumeLength: amount("Długość kwiatostanu (m)", "Length of a plume (m)", 0.05, 0.6, 0.01, 0.42),
      plumeWidth: amount("Szerokość kwiatostanu do jego długości", "Width of a plume to its length", 0.1, 0.8, 0.05, 0.6),
      bristles: yesNo("Kwiatostany jak szczotka do butelek", "Plumes like a bottle brush", false),
      open: amount("Rozchylenie kępy (0 wąska, 1 półkula)", "Opening of the tuft (0 narrow, 1 half a ball)", 0, 1, 0.05, 0),
      leafy: amount("Część wysokości, którą zajmują źdźbła", "Part of the height that blades take", 0.4, 1, 0.05, 1),
    },
  },
  "leafy-bush": {
    name: { pl: "Krzew z pojedynczymi kwiatami", en: "Bush with single flowers" },
    settings: {
      leaves: count("Liczba gałązek z liśćmi", "Number of leafy sprigs", 30, 80, 76),
      leafSize: amount("Długość gałązki z liśćmi (m)", "Length of a leafy sprig (m)", 0.08, 0.4, 0.01, 0.23),
      flowers: count("Liczba kwiatów", "Number of flowers", 0, 40, 28),
      flowerSize: amount("Średnica kwiatu (m)", "Width of a flower (m)", 0.02, 0.2, 0.005, 0.11),
      hips: yesNo("Czerwone owoce zimą", "Red hips in winter", true),
      leaf: choice("Kształt liści", "Shape of the leaves", { rose: { pl: "Jak u róży", en: "As on a rose" }, fingers: { pl: "Z pięciu wąskich listków", en: "Of five narrow leaflets" }, divided: { pl: "Podzielony na ostre listki", en: "Divided into pointed leaflets" } }, "rose"),
      flower: choice("Rodzaj kwiatu", "Kind of flower", { full: { pl: "Pełny", en: "Double" }, saucer: { pl: "Płaski, z pięciu płatków", en: "Flat, of five petals" }, bowl: { pl: "Duża miska nad liśćmi", en: "Large bowl above the leaves" } }, "full"),
    },
  },
  "round-heads": {
    name: { pl: "Krzew z kulistymi kwiatostanami", en: "Bush with round flower heads" },
    settings: {
      heads: count("Liczba kwiatostanów", "Number of flower heads", 6, 22, 22),
      headSize: amount("Średnica kwiatostanu (m)", "Width of a flower head (m)", 0.08, 0.4, 0.01, 0.25),
      leafSize: amount("Długość liścia (m)", "Length of a leaf (m)", 0.08, 0.4, 0.01, 0.24),
      dryHeads: yesNo("Suche kwiatostany zostają na zimę", "Dry heads stay for the winter", true),
    },
  },
  spikes: {
    name: { pl: "Poduszka z kłosami kwiatów", en: "Cushion with flower spikes" },
    settings: {
      spikes: count("Liczba kłosów", "Number of spikes", 8, 40, 32),
      spikeLength: amount("Długość kłosa (m)", "Length of a spike (m)", 0.03, 0.4, 0.005, 0.085),
      cushion: amount("Część wysokości, którą zajmują liście", "Part of the height that leaves take", 0.3, 0.8, 0.05, 0.55),
      leafWidth: amount("Szerokość liścia (m)", "Width of a leaf (m)", 0.005, 0.05, 0.001, 0.015),
      broadLeaves: yesNo("Owalne liście zamiast igieł", "Oval leaves in place of needles", false),
      lean: amount("Rozchylenie kłosów (0 pionowe, 1 na boki)", "Leaning of spikes (0 upright, 1 to the sides)", 0, 1, 0.05, 0.5),
      loose: yesNo("Kłosy z osobnych okółków kwiatów", "Spikes of separate rings of flowers", false),
    },
  },
  rosette: {
    name: { pl: "Rozeta szerokich liści", en: "Rosette of broad leaves" },
    settings: {
      leaves: count("Liczba liści", "Number of leaves", 8, 34, 30),
      leafSize: amount("Długość liścia jako część promienia rośliny", "Length of a leaf as a part of the plant's radius", 0.3, 0.9, 0.05, 0.6),
      roundness: amount("Szerokość liścia do jego długości", "Width of a leaf to its length", 0.4, 1.2, 0.05, 1.1),
      stalks: count("Liczba pędów kwiatowych", "Number of flower stalks", 0, 6, 5),
      smooth: yesNo("Gładkie, błyszczące liście bez żeber", "Smooth glossy leaves without ribs", false),
      bunches: yesNo("Kwiaty w gęstych pękach na czerwonych pędach", "Flowers in dense bunches on red stalks", false),
    },
  },
  "cone-heads": {
    name: { pl: "Krzew ze stożkowymi kwiatostanami", en: "Bush with conical flower heads" },
    settings: {
      heads: count("Liczba kwiatostanów", "Number of flower heads", 6, 36, 28),
      headLength: amount("Długość kwiatostanu (m)", "Length of a flower head (m)", 0.08, 0.5, 0.01, 0.3),
      headWidth: amount("Szerokość kwiatostanu (m)", "Width of a flower head (m)", 0.05, 0.3, 0.01, 0.17),
      pairs: yesNo("Kwiatostany parami", "Flower heads in pairs", false),
      dryHeads: yesNo("Suche kwiatostany zostają na zimę", "Dry heads stay for the winter", true),
      leaves: count("Liczba gałązek z liśćmi", "Number of leafy sprigs", 30, 90, 80),
      leafSize: amount("Długość gałązki z liśćmi (m)", "Length of a leafy sprig (m)", 0.1, 0.9, 0.01, 0.42),
      leaf: leafOfShrub("toothed"),
      legs: amount("Część wysokości bez liści u dołu", "Part of the height without leaves at the bottom", 0, 0.4, 0.05, 0.1),
      bark: colour("Kolor gałęzi", "Colour of the branches", "#7d6348"),
    },
  },
  "flat-heads": {
    name: { pl: "Krzew z płaskimi kwiatostanami", en: "Bush with flat flower heads" },
    settings: {
      stems: count("Liczba pędów", "Number of stems", 10, 44, 24),
      stemColour: colour("Kolor pędów", "Colour of the stems", "#7d6348"),
      spreading: amount("Rozchylenie pędów (0 proste, 1 łukowate)", "Spreading of the stems (0 upright, 1 arching)", 0, 1, 0.05, 0.4),
      heads: count("Liczba kwiatostanów", "Number of flower heads", 0, 30, 24),
      headSize: amount("Średnica kwiatostanu (m)", "Width of a flower head (m)", 0.03, 0.25, 0.01, 0.12),
      domed: amount("Wypukłość kwiatostanu (0 płaski, 1 półkula)", "Rise of a flower head (0 flat, 1 half a ball)", 0, 1, 0.05, 0.3),
      leaves: count("Liczba gałązek z liśćmi", "Number of leafy sprigs", 30, 80, 76),
      leafSize: amount("Długość gałązki z liśćmi (m)", "Length of a leafy sprig (m)", 0.1, 0.9, 0.01, 0.4),
      leaf: leafOfShrub("oval"),
    },
  },
  garlands: {
    name: { pl: "Krzew z łukowatymi gałązkami", en: "Bush of arching branches" },
    settings: {
      branches: count("Liczba pęków gałązek", "Number of sprays of branches", 16, 46, 44),
      arch: amount("Przewieszanie (0 sztywne, 1 łuk)", "Arching (0 stiff, 1 an arch)", 0, 1, 0.05, 0.7),
      bark: colour("Kolor gałązek", "Colour of the branches", "#7a5a44"),
      sprayWidth: amount("Szerokość pęku gałązek (m)", "Width of a spray (m)", 0.1, 0.9, 0.01, 0.45),
      flowersEverywhere: yesNo("Kwiaty na całej długości gałązek", "Flowers along the whole branches", true),
      berries: yesNo("Czerwone owoce jesienią i zimą", "Red berries in autumn and winter", false),
    },
  },
  "leathery-bush": {
    name: { pl: "Zimozielony krzew o skórzastych liściach", en: "Evergreen bush with leathery leaves" },
    settings: {
      leaves: count("Liczba pęków liści", "Number of leaf bunches", 40, 90, 84),
      leafSize: amount("Szerokość pęku liści (m)", "Width of a leaf bunch (m)", 0.1, 0.8, 0.01, 0.42),
      whorled: yesNo("Liście w okółkach na końcach pędów", "Leaves in whorls at the tips of shoots", true),
      heads: count("Liczba kwiatostanów", "Number of flower heads", 0, 26, 22),
      headSize: amount("Średnica kwiatostanu (m)", "Width of a flower head (m)", 0.02, 0.3, 0.01, 0.2),
      candles: yesNo("Kwiaty w wąskich, stojących gronach", "Flowers in narrow upright spikes", false),
    },
  },
  shoots: {
    name: { pl: "Poduszka cienkich pędów z drobnymi kwiatami", en: "Cushion of thin shoots with tiny flowers" },
    settings: {
      shoots: count("Liczba pęczków pędów", "Number of bunches of shoots", 40, 140, 110),
      shootWidth: amount("Szerokość pęczka (m)", "Width of a bunch (m)", 0.03, 0.3, 0.01, 0.13),
      flowering: amount("Część pędu, którą zajmują kwiaty", "Part of a shoot that flowers take", 0.2, 0.8, 0.05, 0.5),
    },
  },
  "hanging-crown": {
    name: { pl: "Drzewo ze zwisającymi gałązkami", en: "Tree with hanging twigs" },
    settings: {
      bark: colour("Kolor kory", "Colour of the bark", "#efece4"),
      marks: yesNo("Ciemne znaki na korze", "Dark marks on the bark", true),
      branches: count("Liczba gałęzi", "Number of branches", 10, 30, 28),
      foliage: count("Liczba pęków liści", "Number of leaf bunches", 150, 620, 560),
      hang: amount("Długość zwisających gałązek (m)", "Length of the hanging twigs (m)", 0.4, 3, 0.1, 1.7),
    },
  },
  "broad-crown": {
    name: { pl: "Drzewo z szeroką koroną", en: "Tree with a broad crown" },
    settings: {
      bark: colour("Kolor kory", "Colour of the bark", "#8a7a68"),
      bands: yesNo("Poziome paski na korze", "Horizontal bands on the bark", false),
      stems: count("Liczba pni", "Number of trunks", 1, 5, 1),
      crownFrom: amount("Początek korony jako część wysokości", "Start of the crown as a part of the height", 0.05, 0.45, 0.01, 0.2),
      widest: amount("Najszersze miejsce korony (0 dół, 1 góra)", "Widest place of the crown (0 bottom, 1 top)", 0.2, 0.8, 0.05, 0.45),
      layers: amount("Piętrowy układ gałęzi (0 brak, 1 wyraźny)", "Branches in layers (0 none, 1 clear)", 0, 1, 0.05, 0),
      foliage: count("Liczba pęków liści", "Number of leaf bunches", 200, 700, 620),
      leafSize: amount("Długość pęku liści (m)", "Length of a leaf bunch (m)", 0.2, 1.4, 0.05, 0.8),
      leaf: choice("Kształt liści", "Shape of the leaves", {
        whole: { pl: "Owalny, cały", en: "Oval, whole" },
        pleated: { pl: "Owalny, karbowany wzdłuż nerwów", en: "Oval, pleated along the veins" },
        blunt: { pl: "Z tępymi klapami", en: "With blunt lobes" },
        pointed: { pl: "Z ostrymi klapami, jak dłoń", en: "With pointed lobes, like a hand" },
      }, "whole"),
      dryLeaves: yesNo("W żywopłocie suche liście zostają na zimę", "In a hedge dry leaves stay for the winter", false),
      blossom: amount("Część pęków pokryta kwiatami", "Part of the bunches covered with flowers", 0, 1, 0.05, 0.6),
      starry: yesNo("Kwiaty z wąskimi płatkami", "Flowers with narrow petals", false),
      bronze: yesNo("Młode liście brązowe", "Bronze young leaves", false),
      fruits: count("Liczba owoców", "Number of fruits", 0, 44, 0),
      fruit: colour("Kolor dojrzałych owoców", "Colour of ripe fruits", "#c23a2a"),
    },
  },
  "clipped-evergreen": {
    name: { pl: "Strzyżony krzew zimozielony", en: "Clipped evergreen" },
    settings: {
      flatness: amount("Proste boki i płaski wierzch (0 kula, 1 walec)", "Straight sides and a flat top (0 ball, 1 drum)", 0, 1, 0.05, 0.1),
      sprigs: count("Liczba gałązek na powierzchni", "Number of sprigs on the surface", 60, 300, 170),
      leafSize: amount("Długość gałązki (m)", "Length of a sprig (m)", 0.05, 0.3, 0.01, 0.13),
    },
  },
  conifer: {
    name: { pl: "Krzew iglasty gęsty od ziemi", en: "Conifer dense from the ground" },
    settings: {
      taper: amount("Zwężanie ku górze (0 owal, 1 stożek)", "Narrowing to the top (0 oval, 1 cone)", 0, 1, 0.05, 0.9),
      sprays: count("Liczba gałązek", "Number of sprays", 80, 290, 200),
      spraySize: amount("Długość gałązki (m)", "Length of a spray (m)", 0.1, 0.6, 0.01, 0.3),
      scales: yesNo("Płaskie wachlarze łusek zamiast igieł", "Flat fans of scales instead of needles", true),
      loose: amount("Luźny obrys (0 równy, 1 rozwichrzony)", "Loose outline (0 even, 1 shaggy)", 0, 1, 0.05, 0.1),
      berries: count("Liczba czerwonych osnówek jesienią", "Number of red berries in autumn", 0, 14, 0),
      winterBronze: yesNo("Zimą brązowieje", "Turns bronze in winter", false),
    },
  },
  "mountain-pine": {
    name: { pl: "Niska sosna z wzniesionymi pędami", en: "Low pine with upturned shoots" },
    settings: {
      shoots: count("Liczba pędów z igłami", "Number of shoots with needles", 40, 150, 150),
      shootSize: amount("Długość pędu z igłami (m)", "Length of a shoot with needles (m)", 0.1, 0.6, 0.01, 0.34),
      cones: count("Liczba szyszek", "Number of cones", 0, 8, 7),
    },
  },
  "trailing-evergreen": {
    name: { pl: "Zimozielony krzew z płożącymi pędami", en: "Evergreen with trailing shoots" },
    settings: {
      sprigs: count("Liczba gałązek z liśćmi", "Number of leafy sprigs", 60, 220, 150),
      shoots: count("Liczba długich pędów", "Number of long shoots", 0, 24, 14),
      leafSize: amount("Długość gałązki z liśćmi (m)", "Length of a leafy sprig (m)", 0.06, 0.3, 0.01, 0.14),
    },
  },
  daisy: {
    name: { pl: "Bylina z kwiatami jak stokrotki", en: "Perennial with daisy flowers" },
    settings: {
      flowers: count("Liczba kwiatów", "Number of flowers", 0, 60, 18),
      flowerSize: amount("Średnica kwiatu (m)", "Width of a flower (m)", 0.02, 0.15, 0.005, 0.08),
      petalsDown: amount("Opadanie płatków (0 płaskie, 1 zwisające)", "Hanging of petals (0 flat, 1 down)", 0, 1, 0.05, 0.2),
      centre: colour("Kolor środka kwiatu", "Colour of the middle of a flower", "#5a3420"),
      centreHeight: amount("Wysokość środka do jego szerokości", "Height of the middle to its width", 0.1, 1.2, 0.05, 0.4),
      leaves: count("Liczba liści", "Number of leaves", 20, 70, 44),
      leafSize: amount("Długość liścia (m)", "Length of a leaf (m)", 0.05, 0.3, 0.01, 0.15),
      leafy: amount("Część wysokości, którą zajmują liście", "Part of the height that leaves take", 0.3, 1, 0.05, 0.6),
      bushy: yesNo("Gęsta kopuła gałązek z drobnymi liśćmi", "Dense mound of twigs with small leaves", false),
      seedHeads: yesNo("Ciemne środki zostają jesienią", "Dark middles stay in autumn", true),
    },
  },
  "fleshy-stems": {
    name: { pl: "Mięsiste pędy z płaskimi kwiatostanami", en: "Fleshy stems with flat flower heads" },
    settings: {
      heads: count("Liczba pędów z kwiatostanem", "Number of stems with a flower head", 5, 24, 15),
      headSize: amount("Średnica kwiatostanu (m)", "Width of a flower head (m)", 0.04, 0.25, 0.005, 0.13),
      dome: amount("Wypukłość kwiatostanu (0 płaski, 1 kula)", "Dome of a flower head (0 flat, 1 ball)", 0.1, 1, 0.05, 0.35),
      leafSize: amount("Długość liścia (m)", "Length of a leaf (m)", 0.03, 0.2, 0.005, 0.085),
      leafWidth: amount("Szerokość liścia do jego długości", "Width of a leaf to its length", 0.2, 1, 0.05, 0.6),
    },
  },
  "strap-leaves": {
    name: { pl: "Taśmowate liście z kwiatami jak trąbki", en: "Strap leaves with trumpet flowers" },
    settings: {
      leaves: count("Liczba liści", "Number of leaves", 24, 70, 46),
      leafWidth: amount("Szerokość liścia (m)", "Width of a leaf (m)", 0.008, 0.06, 0.001, 0.026),
      arch: amount("Przewieszanie liści (0 sztywne, 1 łuk)", "Arching of leaves (0 stiff, 1 bow)", 0, 1, 0.05, 0.75),
      flowers: count("Liczba kwiatów", "Number of flowers", 0, 14, 9),
      flowerSize: amount("Średnica kwiatu (m)", "Width of a flower (m)", 0.04, 0.2, 0.005, 0.12),
      throat: colour("Kolor gardzieli kwiatu", "Colour of the throat of a flower", "#f4c738"),
    },
  },
  "lobed-mound": {
    name: { pl: "Kępa klapowanych liści", en: "Mound of lobed leaves" },
    settings: {
      leaves: count("Liczba liści", "Number of leaves", 20, 50, 38),
      leafSize: amount("Szerokość liścia (m)", "Width of a leaf (m)", 0.04, 0.25, 0.005, 0.1),
      leafy: amount("Część wysokości, którą zajmują liście", "Part of the height that leaves take", 0.3, 1, 0.05, 0.75),
      stalks: count("Liczba pędów kwiatowych", "Number of flower stalks", 0, 20, 14),
      flowerSize: amount("Średnica kwiatu (m)", "Width of a flower (m)", 0.01, 0.08, 0.005, 0.03),
      airy: yesNo("Zwiewne wiechy drobnych dzwonków", "Airy sprays of tiny bells", false),
    },
  },
  fern: {
    name: { pl: "Pierzaste liście paproci", en: "Fern fronds" },
    settings: {
      fronds: count("Liczba liści", "Number of fronds", 8, 30, 20),
      frondWidth: amount("Szerokość liścia do jego długości", "Width of a frond to its length", 0.15, 0.9, 0.05, 0.3),
      arch: amount("Przewieszanie (0 sztywne, 1 łuk)", "Arching (0 stiff, 1 bow)", 0, 1, 0.05, 0.6),
      leafy: amount("Część wysokości, którą zajmują liście", "Part of the height that fronds take", 0.4, 1, 0.05, 1),
      plumes: count("Liczba puszystych kwiatostanów", "Number of fluffy plumes", 0, 18, 0),
      plumeLength: amount("Długość kwiatostanu (m)", "Length of a plume (m)", 0.05, 0.5, 0.01, 0.25),
    },
  },
  "ground-cover": {
    name: { pl: "Płożący dywan pędów", en: "Creeping carpet of stems" },
    settings: {
      pairs: count("Liczba par liści", "Number of leaf pairs", 30, 100, 75),
      leafSize: amount("Długość liścia (m)", "Length of a leaf (m)", 0.015, 0.12, 0.005, 0.045),
      leafWidth: amount("Szerokość liścia do jego długości", "Width of a leaf to its length", 0.2, 1, 0.05, 0.5),
      flowers: count("Liczba kwiatów", "Number of flowers", 0, 30, 14),
      flowerSize: amount("Średnica kwiatu (m)", "Width of a flower (m)", 0.01, 0.08, 0.005, 0.035),
    },
  },
} as const satisfies Record<string, Described>;

export type ShapeId = keyof typeof SHAPES;
type Value<S> = S extends { kind: "number" } ? number : S extends { kind: "yes-no" } ? boolean : S extends { kind: "choice"; options: infer O } ? keyof O & string : string;
export type SettingsOf<I extends ShapeId> = { -readonly [K in keyof (typeof SHAPES)[I]["settings"]]: Value<(typeof SHAPES)[I]["settings"][K]> };
export type CheckedLook = { [I in ShapeId]: { shape: I; settings: SettingsOf<I> } }[ShapeId];

export const isColour = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function allows(setting: Setting, value: unknown): boolean {
  if (setting.kind === "yes-no") return typeof value === "boolean";
  if (setting.kind === "colour") return isColour(value);
  if (setting.kind === "choice") return typeof value === "string" && Object.hasOwn(setting.options, value);
  return typeof value === "number" && value >= setting.min && value <= setting.max && (setting.step !== 1 || Number.isInteger(value));
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The settings as they are safe to build from, or null when one of them is wrong. A setting that is not given has its usual value, so a Shape can get a new one without a migration. */
export function checkedLook(look: unknown): CheckedLook | null {
  if (!isRecord(look) || typeof look.shape !== "string" || !Object.hasOwn(SHAPES, look.shape) || !isRecord(look.settings)) return null;
  const { shape, settings: given } = look;
  const settings: Record<string, unknown> = {};
  for (const [name, setting] of Object.entries<Setting>(SHAPES[shape as ShapeId].settings)) {
    const value = given[name] === undefined ? setting.usual : given[name];
    if (!allows(setting, value)) return null;
    settings[name] = value;
  }
  return { shape, settings } as CheckedLook;
}
