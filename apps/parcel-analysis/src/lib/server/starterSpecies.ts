import { json } from "database";
import type { Care, Form, Light, Photo, Shaped } from "../garden/catalogue";

/** The published migration that brings the Starter Species. It never changes: a correction is a new migration made with `correctStarterSpecies`. */
export const STARTER_SPECIES = `
CREATE TABLE species (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  name_pl TEXT NOT NULL,
  name_en TEXT NOT NULL,
  latin TEXT NOT NULL,
  form TEXT NOT NULL CHECK (form IN ('tree', 'shrub', 'perennial', 'grass')),
  spread DOUBLE PRECISION NOT NULL CHECK (spread > 0),
  height DOUBLE PRECISION NOT NULL CHECK (height > 0),
  light TEXT[] NOT NULL CHECK (cardinality(light) > 0 AND light <@ ARRAY['sun', 'half', 'shade']),
  evergreen BOOLEAN NOT NULL DEFAULT false,
  bloom_from INTEGER CHECK (bloom_from BETWEEN 1 AND 12),
  bloom_to INTEGER CHECK (bloom_to BETWEEN 1 AND 12),
  bloom_colour TEXT,
  leaf_colour TEXT NOT NULL,
  autumn_colour TEXT,
  words JSONB NOT NULL,
  look JSONB,
  care JSONB,
  description TEXT,
  photo JSONB,
  hidden BOOLEAN NOT NULL DEFAULT false,
  starter JSONB,
  changed_by TEXT,
  changed_at TIMESTAMPTZ,
  CHECK (num_nulls(bloom_from, bloom_to, bloom_colour) IN (0, 3))
);
CREATE UNIQUE INDEX species_latin ON species (lower(latin));
INSERT INTO species (id, position, name_pl, name_en, latin, form, spread, height, light, evergreen, bloom_from, bloom_to, bloom_colour, leaf_colour, autumn_colour, words) VALUES
  ('amelanchier', 10, 'Świdośliwa Lamarcka', 'Juneberry', 'Amelanchier lamarckii', 'tree', 4, 5, '{sun,half}', false, 4, 5, '#fbfbf4', '#6f9a4b', '#d2622a', '[["świdośliw"],["juneberr"],["serviceberr"],["amelanchier"]]'),
  ('maple', 20, 'Klon polny', 'Field maple', 'Acer campestre', 'tree', 6, 9, '{sun,half}', false, NULL, NULL, NULL, '#5f8f3f', '#e0b02e', '[["klon","poln"],["field","maple"]]'),
  ('japanese-maple', 30, 'Klon palmowy', 'Japanese maple', 'Acer palmatum', 'tree', 3, 3.5, '{half}', false, NULL, NULL, NULL, '#8a4a3c', '#c4321f', '[["klon","palmow"],["japanese","maple"]]'),
  ('birch', 40, 'Brzoza brodawkowata', 'Silver birch', 'Betula pendula', 'tree', 6, 15, '{sun}', false, NULL, NULL, NULL, '#86ab55', '#e6c23a', '[["brzoz"],["birch"]]'),
  ('apple', 50, 'Jabłoń domowa', 'Apple tree', 'Malus domestica', 'tree', 4, 4, '{sun}', false, 4, 5, '#f8dfe4', '#6d9645', '#c9a63a', '[["jabłoń"],["jabłon"],["apple","tree"],["crab","apple"]]'),
  ('cherry', 60, 'Wiśnia piłkowana', 'Japanese cherry', 'Prunus serrulata', 'tree', 4, 5, '{sun}', false, 4, 5, '#f4b6c8', '#6b8f47', '#d9772f', '[["wiśni"],["japanese","cherry"]]'),
  ('hornbeam', 70, 'Grab pospolity', 'Hornbeam', 'Carpinus betulus', 'tree', 5, 10, '{sun,half}', false, NULL, NULL, NULL, '#5e8c42', '#d8b040', '[["grab"],["hornbeam"]]'),
  ('pine', 80, 'Sosna górska', 'Mountain pine', 'Pinus mugo', 'tree', 2, 1.8, '{sun}', true, NULL, NULL, NULL, '#3f6b43', NULL, '[["sosn","górsk"],["mountain","pine"],["mugo","pine"],["dwarf","pine"],["kosodrzewin"]]'),
  ('panicle-hydrangea', 90, 'Hortensja bukietowa', 'Panicle hydrangea', 'Hydrangea paniculata', 'shrub', 1.4, 1.8, '{sun,half}', false, 7, 9, '#eef0d8', '#6f9a50', '#c8a24c', '[["hortensj","bukietow"],["panicle","hydrangea"]]'),
  ('hydrangea', 100, 'Hortensja ogrodowa', 'Bigleaf hydrangea', 'Hydrangea macrophylla', 'shrub', 1.2, 1.2, '{half}', false, 6, 9, '#8fa6dd', '#5c8c4a', '#b59a4a', '[["hortensj","ogrodow"],["bigleaf","hydrangea"],["mophead","hydrangea"]]'),
  ('lilac', 110, 'Lilak pospolity', 'Common lilac', 'Syringa vulgaris', 'shrub', 2.5, 3.5, '{sun}', false, 5, 5, '#a98ad0', '#5f8f4a', '#a9a04a', '[["lilak"],["lilac"]]'),
  ('ninebark', 120, 'Pęcherznica kalinolistna', 'Ninebark', 'Physocarpus opulifolius', 'shrub', 1.6, 2.2, '{sun,half}', false, 6, 7, '#f0dfe0', '#6b3440', '#7d2f2f', '[["pęcherznic"],["ninebark"]]'),
  ('barberry', 130, 'Berberys Thunberga', 'Japanese barberry', 'Berberis thunbergii', 'shrub', 0.9, 0.7, '{sun,half}', false, 5, 5, '#ecd25a', '#7a9a45', '#cf4a24', '[["berberys"],["barberr"]]'),
  ('dogwood', 140, 'Dereń biały', 'White dogwood', 'Cornus alba', 'shrub', 1.5, 1.8, '{sun,half,shade}', false, 5, 6, '#f3f2e6', '#8fae6e', '#b5413a', '[["dereń","biał"],["white","dogwood"],["tatarian","dogwood"],["siberian","dogwood"],["red-barked","dogwood"]]'),
  ('grey-spirea', 150, 'Tawuła szara', 'Grefsheim spirea', 'Spiraea cinerea', 'shrub', 1.4, 1.5, '{sun,half}', false, 4, 5, '#fdfdf8', '#7fa35a', '#d0a23c', '[["tawuł","szar"],["grefsheim"],["garland","spirea"]]'),
  ('japanese-spirea', 160, 'Tawuła japońska', 'Japanese spirea', 'Spiraea japonica', 'shrub', 0.8, 0.7, '{sun,half}', false, 6, 8, '#d9688f', '#9dac4c', '#cf6a2e', '[["tawuł","japońsk"],["japanese","spirea"]]'),
  ('euonymus', 170, 'Trzmielina Fortune''a', 'Wintercreeper', 'Euonymus fortunei', 'shrub', 0.8, 0.4, '{sun,half,shade}', true, NULL, NULL, NULL, '#7fa05c', NULL, '[["trzmielin","fortune"],["wintercreeper"]]'),
  ('boxwood', 180, 'Bukszpan wieczniezielony', 'Boxwood', 'Buxus sempervirens', 'shrub', 0.8, 0.9, '{sun,half,shade}', true, NULL, NULL, NULL, '#3f7038', NULL, '[["bukszpan"],["boxwood"]]'),
  ('yew', 190, 'Cis pospolity', 'Yew', 'Taxus baccata', 'shrub', 1, 1.8, '{sun,half,shade}', true, NULL, NULL, NULL, '#2f5a34', NULL, '[["cis"],["yew"]]'),
  ('thuja', 200, 'Żywotnik zachodni', 'White cedar', 'Thuja occidentalis', 'shrub', 0.9, 2.5, '{sun,half}', true, NULL, NULL, NULL, '#3f7044', NULL, '[["żywotnik"],["tuj"],["thuja"],["white","cedar"],["arborvit"]]'),
  ('cherry-laurel', 210, 'Laurowiśnia wschodnia', 'Cherry laurel', 'Prunus laurocerasus', 'shrub', 1.5, 1.5, '{half,shade}', true, 5, 5, '#f6f4e6', '#3a6e3a', NULL, '[["laurowiśni"],["cherry","laurel"]]'),
  ('rhododendron', 220, 'Różanecznik', 'Rhododendron', 'Rhododendron catawbiense', 'shrub', 1.6, 1.8, '{half,shade}', true, 5, 6, '#b765ae', '#3e6d42', NULL, '[["różaneczni"],["rododendron"],["rhododendron"]]'),
  ('rose', 230, 'Róża okrywowa', 'Ground cover rose', 'Rosa', 'shrub', 0.8, 0.8, '{sun}', false, 6, 10, '#df6f8c', '#4f8045', NULL, '[["róż"],["rose"]]'),
  ('cinquefoil', 240, 'Pięciornik krzewiasty', 'Shrubby cinquefoil', 'Dasiphora fruticosa', 'shrub', 0.9, 0.8, '{sun}', false, 6, 9, '#f0cf4a', '#7b9a5a', NULL, '[["pięciornik"],["cinquefoil"]]'),
  ('lavender', 250, 'Lawenda wąskolistna', 'English lavender', 'Lavandula angustifolia', 'shrub', 0.45, 0.5, '{sun}', true, 6, 8, '#8a74c9', '#8ba08a', NULL, '[["lawend"],["lavender"]]'),
  ('heather', 260, 'Wrzos pospolity', 'Heather', 'Calluna vulgaris', 'shrub', 0.4, 0.4, '{sun}', true, 8, 10, '#b56fa8', '#6b8a55', NULL, '[["wrzos"],["heather"]]'),
  ('miscanthus', 270, 'Miskant chiński', 'Chinese silver grass', 'Miscanthus sinensis', 'grass', 1.2, 1.6, '{sun}', false, 9, 11, '#d8c3a5', '#93ab63', '#d3b173', '[["miskant"],["silver","grass"],["miscanthus"]]'),
  ('reed-grass', 280, 'Trzcinnik ostrokwiatowy', 'Feather reed grass', 'Calamagrostis acutiflora', 'grass', 0.6, 1.6, '{sun,half}', false, 6, 9, '#d6bd86', '#a3b06a', '#d8bd7c', '[["trzcinnik"],["reed","grass"]]'),
  ('fountain-grass', 290, 'Rozplenica japońska', 'Fountain grass', 'Pennisetum alopecuroides', 'grass', 0.7, 0.8, '{sun}', false, 8, 10, '#b99b7d', '#98ad66', '#d6b878', '[["rozplenic"],["fountain","grass"]]'),
  ('blue-fescue', 300, 'Kostrzewa sina', 'Blue fescue', 'Festuca glauca', 'grass', 0.3, 0.3, '{sun}', true, NULL, NULL, NULL, '#8fb0b0', NULL, '[["kostrzew"],["fescue"]]'),
  ('coneflower', 310, 'Jeżówka purpurowa', 'Purple coneflower', 'Echinacea purpurea', 'perennial', 0.4, 0.8, '{sun}', false, 7, 9, '#c95f95', '#6d9450', NULL, '[["jeżówk"],["coneflower"],["echinacea"]]'),
  ('catmint', 320, 'Kocimiętka Faassena', 'Catmint', 'Nepeta faassenii', 'perennial', 0.5, 0.4, '{sun}', false, 5, 9, '#8f8fd6', '#93a98c', NULL, '[["kocimiętk"],["catmint"]]'),
  ('sedum', 330, 'Rozchodnik okazały', 'Stonecrop', 'Hylotelephium spectabile', 'perennial', 0.5, 0.5, '{sun}', false, 8, 10, '#c8697f', '#8fb08a', NULL, '[["rozchodnik"],["stonecrop"],["sedum"]]'),
  ('sage', 340, 'Szałwia omszona', 'Woodland sage', 'Salvia nemorosa', 'perennial', 0.4, 0.5, '{sun}', false, 6, 8, '#6750b5', '#7b9a66', NULL, '[["szałwi"],["sage"],["salvia"]]'),
  ('rudbeckia', 350, 'Rudbekia błyskotliwa', 'Black-eyed Susan', 'Rudbeckia fulgida', 'perennial', 0.4, 0.6, '{sun,half}', false, 7, 10, '#f0b429', '#5f8c44', NULL, '[["rudbeki"],["rudbeckia"],["black-eyed"]]'),
  ('daylily', 360, 'Liliowiec ogrodowy', 'Daylily', 'Hemerocallis', 'perennial', 0.6, 0.7, '{sun,half}', false, 6, 8, '#ec9440', '#7da350', NULL, '[["liliow"],["daylil"]]'),
  ('peony', 370, 'Piwonia chińska', 'Peony', 'Paeonia lactiflora', 'perennial', 0.8, 0.8, '{sun}', false, 5, 6, '#ea9dbb', '#4f7f42', NULL, '[["piwoni"],["peon"]]'),
  ('aster', 380, 'Aster krzaczasty', 'Bushy aster', 'Symphyotrichum dumosum', 'perennial', 0.4, 0.4, '{sun}', false, 9, 10, '#9a7fd1', '#5f8a4a', NULL, '[["aster"],["michaelmas"]]'),
  ('cranesbill', 390, 'Bodziszek korzeniasty', 'Bigroot geranium', 'Geranium macrorrhizum', 'perennial', 0.4, 0.3, '{sun,half,shade}', false, 5, 7, '#d889b4', '#6f9d5a', '#b8693f', '[["bodzisz"],["geranium"],["cranesbill"]]'),
  ('hosta', 400, 'Funkia Siebolda', 'Hosta', 'Hosta sieboldiana', 'perennial', 0.8, 0.6, '{half,shade}', false, 6, 7, '#ddd3ea', '#7fa694', '#d9bd55', '[["funki"],["hosta"]]'),
  ('fern', 410, 'Narecznica samcza', 'Male fern', 'Dryopteris filix-mas', 'perennial', 0.8, 0.9, '{half,shade}', false, NULL, NULL, NULL, '#5b8f45', '#b08a4a', '[["narecznic"],["paproć"],["fern"]]'),
  ('astilbe', 420, 'Tawułka Arendsa', 'Astilbe', 'Astilbe arendsii', 'perennial', 0.5, 0.8, '{half,shade}', false, 6, 8, '#e08fb0', '#5f8d4c', NULL, '[["tawułk"],["astilbe"]]'),
  ('heuchera', 430, 'Żurawka ogrodowa', 'Coral bells', 'Heuchera', 'perennial', 0.4, 0.3, '{half,shade}', true, 6, 7, '#ecc9cc', '#8a4a55', NULL, '[["żurawk"],["coral","bells"],["heuchera"]]'),
  ('bergenia', 440, 'Bergenia sercowata', 'Bergenia', 'Bergenia cordifolia', 'perennial', 0.5, 0.4, '{sun,half,shade}', true, 4, 5, '#d9709c', '#4f8048', '#9a4a40', '[["bergeni"]]'),
  ('periwinkle', 450, 'Barwinek pospolity', 'Lesser periwinkle', 'Vinca minor', 'perennial', 0.4, 0.15, '{half,shade}', true, 4, 5, '#7f86da', '#3f7340', NULL, '[["barwinek"],["periwinkle"]]');
UPDATE species SET starter = to_jsonb(species) - ARRAY['id', 'position', 'hidden', 'starter', 'changed_by', 'changed_at'];
`;

/** The columns that belong to the starter settings of a Species. */
export interface StarterValues {
  name_pl: string;
  name_en: string;
  latin: string;
  form: Form;
  spread: number;
  height: number;
  light: Light[];
  evergreen: boolean;
  bloom_from: number | null;
  bloom_to: number | null;
  bloom_colour: string | null;
  leaf_colour: string;
  autumn_colour: string | null;
  words: string[][];
  look: Shaped | null;
  care: Care | null;
  description: string | null;
  photo: Photo | null;
}

/** SQL for a later migration. "Restore" gives the corrected settings also for a Species that an admin changed, but the Species itself stays as the admin left it. */
export function correctStarterSpecies(id: string, values: Partial<StarterValues>): string {
  const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
  const fixed = `${text(json(values))}::jsonb`;
  return `
UPDATE species SET starter = starter || ${fixed} WHERE id = ${text(id)} AND starter IS NOT NULL;
UPDATE species SET ${Object.keys(values).map((column) => `${column} = fixed.${column}`).join(", ")}
  FROM jsonb_populate_record(NULL::species, ${fixed}) AS fixed
  WHERE species.id = ${text(id)} AND species.starter IS NOT NULL AND species.changed_at IS NULL;`;
}
