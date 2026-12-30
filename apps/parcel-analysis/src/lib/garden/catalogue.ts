import type { Both } from "language";

export type Form = "tree" | "shrub" | "perennial" | "grass";
export type Light = "sun" | "half" | "shade";

export interface Species {
  id: string;
  name: Both;
  latin: string;
  form: Form;
  spread: number;
  height: number;
  /** Every light the plant grows well in. */
  light: Light[];
  evergreen?: boolean;
  /** First and last month of flowering in Poland, and the colour. */
  bloom?: [number, number, string];
  leaf: string;
  autumn?: string;
  /** Beginnings of words that all stand in the name of the plant, in either language. */
  words: string[][];
}

const plant = (id: string, form: Form, pl: string, en: string, latin: string, spread: number, height: number, light: string, leaf: string, words: string, more: Pick<Species, "evergreen" | "bloom" | "autumn"> = {}): Species => ({
  id, form, name: { pl, en }, latin, spread, height, leaf, ...more,
  light: [...light].map((c) => (c === "s" ? "sun" : c === "h" ? "half" : "shade")),
  words: words.split("|").map((w) => w.split(" ")),
});

/** Sizes are those of grown plants, in metres. */
export const CATALOGUE: Species[] = [
  plant("amelanchier", "tree", "Świdośliwa Lamarcka", "Juneberry", "Amelanchier lamarckii", 4, 5, "sh", "#6f9a4b", "świdośliw|juneberr|serviceberr|amelanchier", { bloom: [4, 5, "#fbfbf4"], autumn: "#d2622a" }),
  plant("maple", "tree", "Klon polny", "Field maple", "Acer campestre", 6, 9, "sh", "#5f8f3f", "klon poln|field maple", { autumn: "#e0b02e" }),
  plant("japanese-maple", "tree", "Klon palmowy", "Japanese maple", "Acer palmatum", 3, 3.5, "h", "#8a4a3c", "klon palmow|japanese maple", { autumn: "#c4321f" }),
  plant("birch", "tree", "Brzoza brodawkowata", "Silver birch", "Betula pendula", 6, 15, "s", "#86ab55", "brzoz|birch", { autumn: "#e6c23a" }),
  plant("apple", "tree", "Jabłoń domowa", "Apple tree", "Malus domestica", 4, 4, "s", "#6d9645", "jabłoń|jabłon|apple tree|crab apple", { bloom: [4, 5, "#f8dfe4"], autumn: "#c9a63a" }),
  plant("cherry", "tree", "Wiśnia piłkowana", "Japanese cherry", "Prunus serrulata", 4, 5, "s", "#6b8f47", "wiśni|japanese cherry", { bloom: [4, 5, "#f4b6c8"], autumn: "#d9772f" }),
  plant("hornbeam", "tree", "Grab pospolity", "Hornbeam", "Carpinus betulus", 5, 10, "sh", "#5e8c42", "grab|hornbeam", { autumn: "#d8b040" }),
  plant("pine", "tree", "Sosna górska", "Mountain pine", "Pinus mugo", 2, 1.8, "s", "#3f6b43", "sosn górsk|mountain pine|mugo pine|dwarf pine|kosodrzewin", { evergreen: true }),
  plant("panicle-hydrangea", "shrub", "Hortensja bukietowa", "Panicle hydrangea", "Hydrangea paniculata", 1.4, 1.8, "sh", "#6f9a50", "hortensj bukietow|panicle hydrangea", { bloom: [7, 9, "#eef0d8"], autumn: "#c8a24c" }),
  plant("hydrangea", "shrub", "Hortensja ogrodowa", "Bigleaf hydrangea", "Hydrangea macrophylla", 1.2, 1.2, "h", "#5c8c4a", "hortensj ogrodow|bigleaf hydrangea|mophead hydrangea", { bloom: [6, 9, "#8fa6dd"], autumn: "#b59a4a" }),
  plant("lilac", "shrub", "Lilak pospolity", "Common lilac", "Syringa vulgaris", 2.5, 3.5, "s", "#5f8f4a", "lilak|lilac", { bloom: [5, 5, "#a98ad0"], autumn: "#a9a04a" }),
  plant("ninebark", "shrub", "Pęcherznica kalinolistna", "Ninebark", "Physocarpus opulifolius", 1.6, 2.2, "sh", "#6b3440", "pęcherznic|ninebark", { bloom: [6, 7, "#f0dfe0"], autumn: "#7d2f2f" }),
  plant("barberry", "shrub", "Berberys Thunberga", "Japanese barberry", "Berberis thunbergii", 0.9, 0.7, "sh", "#7a9a45", "berberys|barberr", { bloom: [5, 5, "#ecd25a"], autumn: "#cf4a24" }),
  plant("dogwood", "shrub", "Dereń biały", "White dogwood", "Cornus alba", 1.5, 1.8, "shc", "#8fae6e", "dereń biał|white dogwood|tatarian dogwood|siberian dogwood|red-barked dogwood", { bloom: [5, 6, "#f3f2e6"], autumn: "#b5413a" }),
  plant("grey-spirea", "shrub", "Tawuła szara", "Grefsheim spirea", "Spiraea cinerea", 1.4, 1.5, "sh", "#7fa35a", "tawuł szar|grefsheim|garland spirea", { bloom: [4, 5, "#fdfdf8"], autumn: "#d0a23c" }),
  plant("japanese-spirea", "shrub", "Tawuła japońska", "Japanese spirea", "Spiraea japonica", 0.8, 0.7, "sh", "#9dac4c", "tawuł japońsk|japanese spirea", { bloom: [6, 8, "#d9688f"], autumn: "#cf6a2e" }),
  plant("euonymus", "shrub", "Trzmielina Fortune'a", "Wintercreeper", "Euonymus fortunei", 0.8, 0.4, "shc", "#7fa05c", "trzmielin fortune|wintercreeper", { evergreen: true }),
  plant("boxwood", "shrub", "Bukszpan wieczniezielony", "Boxwood", "Buxus sempervirens", 0.8, 0.9, "shc", "#3f7038", "bukszpan|boxwood", { evergreen: true }),
  plant("yew", "shrub", "Cis pospolity", "Yew", "Taxus baccata", 1, 1.8, "shc", "#2f5a34", "cis|yew", { evergreen: true }),
  plant("thuja", "shrub", "Żywotnik zachodni", "White cedar", "Thuja occidentalis", 0.9, 2.5, "sh", "#3f7044", "żywotnik|tuj|thuja|white cedar|arborvit", { evergreen: true }),
  plant("cherry-laurel", "shrub", "Laurowiśnia wschodnia", "Cherry laurel", "Prunus laurocerasus", 1.5, 1.5, "hc", "#3a6e3a", "laurowiśni|cherry laurel", { evergreen: true, bloom: [5, 5, "#f6f4e6"] }),
  plant("rhododendron", "shrub", "Różanecznik", "Rhododendron", "Rhododendron catawbiense", 1.6, 1.8, "hc", "#3e6d42", "różaneczni|rododendron|rhododendron", { evergreen: true, bloom: [5, 6, "#b765ae"] }),
  plant("rose", "shrub", "Róża okrywowa", "Ground cover rose", "Rosa", 0.8, 0.8, "s", "#4f8045", "róż|rose", { bloom: [6, 10, "#df6f8c"] }),
  plant("cinquefoil", "shrub", "Pięciornik krzewiasty", "Shrubby cinquefoil", "Dasiphora fruticosa", 0.9, 0.8, "s", "#7b9a5a", "pięciornik|cinquefoil", { bloom: [6, 9, "#f0cf4a"] }),
  plant("lavender", "shrub", "Lawenda wąskolistna", "English lavender", "Lavandula angustifolia", 0.45, 0.5, "s", "#8ba08a", "lawend|lavender", { evergreen: true, bloom: [6, 8, "#8a74c9"] }),
  plant("heather", "shrub", "Wrzos pospolity", "Heather", "Calluna vulgaris", 0.4, 0.4, "s", "#6b8a55", "wrzos|heather", { evergreen: true, bloom: [8, 10, "#b56fa8"] }),
  plant("miscanthus", "grass", "Miskant chiński", "Chinese silver grass", "Miscanthus sinensis", 1.2, 1.6, "s", "#93ab63", "miskant|silver grass|miscanthus", { bloom: [9, 11, "#d8c3a5"], autumn: "#d3b173" }),
  plant("reed-grass", "grass", "Trzcinnik ostrokwiatowy", "Feather reed grass", "Calamagrostis acutiflora", 0.6, 1.6, "sh", "#a3b06a", "trzcinnik|reed grass", { bloom: [6, 9, "#d6bd86"], autumn: "#d8bd7c" }),
  plant("fountain-grass", "grass", "Rozplenica japońska", "Fountain grass", "Pennisetum alopecuroides", 0.7, 0.8, "s", "#98ad66", "rozplenic|fountain grass", { bloom: [8, 10, "#b99b7d"], autumn: "#d6b878" }),
  plant("blue-fescue", "grass", "Kostrzewa sina", "Blue fescue", "Festuca glauca", 0.3, 0.3, "s", "#8fb0b0", "kostrzew|fescue", { evergreen: true }),
  plant("coneflower", "perennial", "Jeżówka purpurowa", "Purple coneflower", "Echinacea purpurea", 0.4, 0.8, "s", "#6d9450", "jeżówk|coneflower|echinacea", { bloom: [7, 9, "#c95f95"] }),
  plant("catmint", "perennial", "Kocimiętka Faassena", "Catmint", "Nepeta faassenii", 0.5, 0.4, "s", "#93a98c", "kocimiętk|catmint", { bloom: [5, 9, "#8f8fd6"] }),
  plant("sedum", "perennial", "Rozchodnik okazały", "Stonecrop", "Hylotelephium spectabile", 0.5, 0.5, "s", "#8fb08a", "rozchodnik|stonecrop|sedum", { bloom: [8, 10, "#c8697f"] }),
  plant("sage", "perennial", "Szałwia omszona", "Woodland sage", "Salvia nemorosa", 0.4, 0.5, "s", "#7b9a66", "szałwi|sage|salvia", { bloom: [6, 8, "#6750b5"] }),
  plant("rudbeckia", "perennial", "Rudbekia błyskotliwa", "Black-eyed Susan", "Rudbeckia fulgida", 0.4, 0.6, "sh", "#5f8c44", "rudbeki|rudbeckia|black-eyed", { bloom: [7, 10, "#f0b429"] }),
  plant("daylily", "perennial", "Liliowiec ogrodowy", "Daylily", "Hemerocallis", 0.6, 0.7, "sh", "#7da350", "liliow|daylil", { bloom: [6, 8, "#ec9440"] }),
  plant("peony", "perennial", "Piwonia chińska", "Peony", "Paeonia lactiflora", 0.8, 0.8, "s", "#4f7f42", "piwoni|peon", { bloom: [5, 6, "#ea9dbb"] }),
  plant("aster", "perennial", "Aster krzaczasty", "Bushy aster", "Symphyotrichum dumosum", 0.4, 0.4, "s", "#5f8a4a", "aster|michaelmas", { bloom: [9, 10, "#9a7fd1"] }),
  plant("cranesbill", "perennial", "Bodziszek korzeniasty", "Bigroot geranium", "Geranium macrorrhizum", 0.4, 0.3, "shc", "#6f9d5a", "bodzisz|geranium|cranesbill", { bloom: [5, 7, "#d889b4"], autumn: "#b8693f" }),
  plant("hosta", "perennial", "Funkia Siebolda", "Hosta", "Hosta sieboldiana", 0.8, 0.6, "hc", "#7fa694", "funki|hosta", { bloom: [6, 7, "#ddd3ea"], autumn: "#d9bd55" }),
  plant("fern", "perennial", "Narecznica samcza", "Male fern", "Dryopteris filix-mas", 0.8, 0.9, "hc", "#5b8f45", "narecznic|paproć|fern", { autumn: "#b08a4a" }),
  plant("astilbe", "perennial", "Tawułka Arendsa", "Astilbe", "Astilbe arendsii", 0.5, 0.8, "hc", "#5f8d4c", "tawułk|astilbe", { bloom: [6, 8, "#e08fb0"] }),
  plant("heuchera", "perennial", "Żurawka ogrodowa", "Coral bells", "Heuchera", 0.4, 0.3, "hc", "#8a4a55", "żurawk|coral bells|heuchera", { evergreen: true, bloom: [6, 7, "#ecc9cc"] }),
  plant("bergenia", "perennial", "Bergenia sercowata", "Bergenia", "Bergenia cordifolia", 0.5, 0.4, "shc", "#4f8048", "bergeni", { evergreen: true, bloom: [4, 5, "#d9709c"], autumn: "#9a4a40" }),
  plant("periwinkle", "perennial", "Barwinek pospolity", "Lesser periwinkle", "Vinca minor", 0.4, 0.15, "hc", "#3f7340", "barwinek|periwinkle", { evergreen: true, bloom: [4, 5, "#7f86da"] }),
];

/** Letters after the beginning of a word that still make the same word: "róża" and "róże", but not "rose" and "rosemary". */
const ENDING = 3;

/** Names from the model carry varieties, such as "Hortensja bukietowa 'Limelight'". The first entry that fits wins, so narrower names stand first. */
export function speciesOf(name: string): Species | null {
  const words = name.toLowerCase().replace(/\s['‘„"].*$/u, "").split(/\s+/);
  return CATALOGUE.find((s) => s.words.some((all) => all.every((start) => words.some((w) => w.startsWith(start) && w.length - start.length <= ENDING)))) ?? null;
}

export const speciesById = (id: string): Species | null => CATALOGUE.find((s) => s.id === id) ?? null;
