import { type Both, inSpoken, spoken } from "language";
import type { Decision } from "./project";
import type { ElementKind } from "./types";

export const KIND_NAMES: Record<ElementKind, Both> = {
  building: { pl: "budynek", en: "building" }, parking: { pl: "parking", en: "parking" }, drive: { pl: "dojazd", en: "drive" }, path: { pl: "dojście lub ścieżka", en: "path" },
  terrace: { pl: "taras", en: "terrace" }, waste: { pl: "miejsce na odpady", en: "place for waste" }, bed: { pl: "rabata", en: "bed" }, hedge: { pl: "żywopłot", en: "hedge" },
  tree: { pl: "drzewo", en: "tree" }, water: { pl: "woda", en: "water" }, carport: { pl: "wiata", en: "carport" }, gazebo: { pl: "altana", en: "gazebo" },
  shed: { pl: "domek narzędziowy", en: "tool shed" }, furniture: { pl: "wyposażenie", en: "furniture" },
};
export const kindName = (kind: ElementKind) => inSpoken(KIND_NAMES[kind]);
export const VERDICTS: Record<Decision["verdict"], Both> = {
  continue: { pl: "Analizujemy dalej", en: "Continue the analysis" }, hold: { pl: "Wstrzymane", en: "On hold" }, reject: { pl: "Odrzucone", en: "Rejected" },
};

const ENGLISH = new Map(Object.entries({
  "Anna, projektantka": "Anna, designer",
  "Marek, prawnik": "Marek, lawyer",
  "Ewa, przygotowanie inwestycji": "Ewa, project preparation",

  "powiat nie udostępnia tu swojej ewidencji": "the county does not share its register here",
  "autor nieznany": "unknown author",

  "Brak danych o sąsiednich działkach": "No data about neighbouring plots",
  "Brak danych o budynkach": "No data about buildings",
  "Brak danych o użytkach i drogach": "No data about land use and roads",
  "Brak przeznaczenia terenu": "No zoning data",
  "Brak linii zabudowy": "No building lines",
  "Nie sprawdzono planów miejscowych": "Local plans were not checked",
  "Nie sprawdzono planu ogólnego": "The general plan was not checked",
  "Brak wysokości terenu": "No ground heights",
  "Powierzchnia ewidencyjna": "Registered area",
  "Dokładność punktów granicznych": "Accuracy of boundary points",
  "Brak obowiązującego planu miejscowego": "No local plan in force",
  "Droga rozpoznana po osi ulicy": "Road recognised by the axis of the street",
  "Nie wiadomo, gdzie jest droga": "It is not known where the road is",
  "Plan miejscowy do sprawdzenia w gminie": "Local plan to check with the municipality",
  "Symbol strefy i linie zabudowy": "Zone symbol and building lines",
  "Strefa i linie zabudowy odczytane z rysunku planu": "Zone and building lines read from the drawing of the plan",
  "Działka leży w kilku strefach planu": "The plot lies in several zones of the plan",
  "Brak przeznaczenia w danych miasta": "No zone in the city's data",
  "Plan obejmuje część działki": "The plan covers a part of the plot",
  "Linia zabudowy kończy się na działce": "A building line ends on the plot",
  "Brak sąsiadującej drogi": "No adjoining road",
  "Zjazd na działkę": "Access to the plot",
  "zjazd w założonym miejscu": "access at the assumed place",
  "Obecne zagospodarowanie": "Present use",
  "Budynki w sąsiedztwie": "Buildings nearby",

  "Kilka działek jako jeden teren": "Several plots as one site",
  "Część terenu nie ma planu miejscowego": "A part of the site has no local plan",
  "Limity pozostałych stref": "Limits of the other zones",
  "Limity strefy": "Limits of the zone",
  "Działki mają różne plany lub strefy": "The plots have different plans or zones",
  "Działki leżą w różnych gminach": "The plots lie in different municipalities",
  "Część terenu to droga w ewidencji": "A part of the site is a road in the register",
  "Obrysy działek nachodzą na siebie": "The outlines of the plots overlap",
  "Szczelina między działkami": "A gap between the plots",
  "Granica wewnątrz terenu": "Boundary inside the site",

  "geometria": "geometry",
  "ewidencja": "register",
  "rysunek planu": "drawing of the plan",
  "plan ogólny": "general plan",
  "założenie użytkownika": "user's assumption",
  "zamierzenie": "brief",
  "standard firmy": "company standard",
  "zasada projektowa": "design rule",

  "Wszystko mieści się na działce": "Everything fits on the plot",
  "Elementy na siebie nie nachodzą": "Elements do not overlap",
  "Rośliny a słońce": "Plants and sun",
  "dane o gatunkach": "data about species",
  "Kolizja z istniejącym budynkiem": "Clash with an existing building",
  "Dojazd łączy drogę z parkingiem": "The drive links the road with the parking",
  "Ściana min. 3 m od granicy": "Wall at least 3 m from the boundary",
  "Ściana z oknem lub drzwiami min. 4 m od granicy": "Wall with a window or door at least 4 m from the boundary",
  "Taras min. 1,5 m od granicy": "Terrace at least 1.5 m from the boundary",
  "Parking min. 3 m od granicy (6 m powyżej 10 miejsc)": "Parking at least 3 m from the boundary (6 m above 10 spaces)",
  "Parking min. 7 m od okien (10 m powyżej 10 miejsc)": "Parking at least 7 m from windows (10 m above 10 spaces)",
  "Odległość od okien własnego domu": "Distance from the windows of the own house",
  "Odpady min. 3 m od granicy": "Waste at least 3 m from the boundary",
  "Odpady min. 10 m od okien i drzwi": "Waste at least 10 m from windows and doors",
  "Odpady a okna sąsiednich budynków": "Waste and the windows of buildings nearby",
  "Miejsce na odpady": "Place for waste",
  "Budynek w obszarze zabudowy": "Building inside the buildable area",
  "Powierzchnia zabudowy": "Building coverage",
  "Intensywność zabudowy": "Floor area ratio",
  "Powierzchnia biologicznie czynna": "Green area",
  "Wysokość budynku": "Building height",
  "Limity planu ogólnego": "Limits of the general plan",
  "Liczba miejsc postojowych": "Number of parking spaces",
  "Przeznaczenie terenu": "Zoning",
  "Forma zabudowy": "Form of building",
  "Wymagana powierzchnia kondygnacji": "Wanted floor area",
  "Wymagane elementy": "Required elements",
  "Rzut budynku": "Building footprint",
  "Liczba kondygnacji": "Number of storeys",
  "Liczba lokali": "Number of dwellings",
  "Miejsca mieszczą się na parkingu": "The spaces fit in the parking",

  "Ogród omija budynek": "The garden leaves the building free",
  "Rośliny mieszczą się po wyrośnięciu": "Grown plants fit",
  "Rzeczy mają prawdziwe rozmiary": "Things have real sizes",
  "Rabaty są obsadzone": "The beds are planted",
  "Rośliny obok siebie mają zgodne potrzeby": "Plants next to each other have matching needs",
  "Rabaty i drzewa mają podane rośliny": "Beds and trees name their plants",
  "Auto dojedzie na miejsce": "A car can reach its place",
  "Wiata, altana i domek min. 3 m od granicy": "Carport, gazebo and shed at least 3 m from the boundary",
  "Pod umeblowaną altaną nie ma drugich mebli": "No second furniture under a furnished gazebo",
  "Palenisko min. 3 m od budynków i granicy": "Fire pit at least 3 m from buildings and the boundary",
  "Powierzchnia zabudowy z wiatą i altaną": "Building coverage with the carport and gazebo",

  "Liczba elementów": "Number of elements",
  "Wymiary": "Dimensions",
  "Odległość": "Distance",
}));
const KINDS = new Map(Object.values(KIND_NAMES).map(({ pl, en }) => [pl, en]));

const MAX_PARTS = 6;
function english(name: string): string | undefined {
  const known = ENGLISH.get(name) ?? /^§ [^,]+$/.exec(name)?.[0];
  if (known) return known;
  const [, task] = /^Sprawdź: (.+)$/.exec(name) ?? [];
  if (task) return `Check: ${english(task) ?? task}`;
  const [, plan] = /^plan nr ([^,]+)$/.exec(name) ?? [];
  if (plan) return `plan no. ${plan}`;
  const [, zone] = /^plan ogólny, strefa ([^,]+)$/.exec(name) ?? [];
  if (zone) return `general plan, zone ${zone}`;
  const [, measure, kinds] = /^(Liczba elementów|Wymiary|Odległość): (.+)$/.exec(name) ?? [];
  if (kinds) return `${ENGLISH.get(measure!)}: ${kinds.split(" – ").map((k) => KINDS.get(k) ?? k).join(" – ")}`;
  // A task may hold a long text of the person, and trying every comma on both sides doubles the work with each one.
  if (name.split(", ").length > MAX_PARTS) return;
  for (const { index } of name.matchAll(/, /g)) {
    const [source, title] = [english(name.slice(0, index)), english(name.slice(index + 2))];
    if (source && title) return `${source}, ${title}`;
  }
}

/**
 * Names of rules, their sources, gaps, tasks and people are kept in projects and compared, so they stay Polish there
 * and get the language of the reader only here.
 */
export const named = (name: string): string => (spoken() === "pl" ? name : english(name) ?? name);

interface SkillNames { title: string; description: string; variants: { name: string }[]; english: { title: string; description: string; variants: string[] } }
export const skillTitle = (s: SkillNames) => inSpoken({ pl: s.title, en: s.english.title });
export const skillDescription = (s: SkillNames) => inSpoken({ pl: s.description, en: s.english.description });
/** The name of a garden that a person starts without the agent. */
export const OWN_GARDEN: Both = { pl: "Własny ogród", en: "Own garden" };
/** A layout keeps the Polish name of its variant, also in the project. */
export function variantName(name: string, skills: SkillNames[]): string {
  if (spoken() === "pl") return name;
  if (name === OWN_GARDEN.pl) return OWN_GARDEN.en;
  for (const s of skills) {
    const at = s.variants.findIndex((v) => v.name === name);
    if (at >= 0) return s.english.variants[at]!;
  }
  return name;
}

/** A number written with a point, in the way of the reader. */
export const decimal = (v: string) => (spoken() === "pl" ? v.replace(".", ",") : v);
