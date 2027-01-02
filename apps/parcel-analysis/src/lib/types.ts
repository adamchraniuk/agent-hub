import type { Measurements } from "./geo/measure";
import type { Point, Polygon, Segment } from "./geo/polygon";
import type { Line } from "./geo/ribbon";
import type { SurveyCrs } from "./geo/projection";
import type { PlanDrawing } from "./sources/planDrawing";

/** What the model read from the official drawing of the plan. Points are in the plot's survey system. */
export interface PlanReading {
  /** Id of the plan. */
  plan: string;
  /** Address of the drawing that was read. */
  drawing?: string;
  zones: { symbol: string; share: number }[];
  lines: { obligatory: boolean; points: Point[] }[];
  /** False when the resolution is a scan, so the symbol could not be looked up in it. */
  inResolution: boolean;
}

/** Everything fetched for one parcel. Coordinates are in `crs`, easting first. */
export interface ParcelSources {
  id: string;
  fetchedAt: string;
  region: string;
  /** Missing in plots saved before the app covered the whole country. Their system is EPSG:2179. */
  commune?: string;
  crs?: SurveyCrs;
  /** Square metres, where the county publishes it. */
  registeredArea?: number | null;
  /** What no public service gives for this place. */
  unavailable?: SourceName[];
  polygon: Polygon;
  neighbours: { id: string; polygon: Polygon }[];
  buildings: { id: string; kind: string; storeys: number | null; polygon: Polygon }[];
  landUse: { code: string; polygon: Polygon }[];
  zones: { plan: string; symbol: string; description: string; polygon: Polygon }[];
  buildingLines: { plan: string; kind: string; points: Point[] }[];
  localPlans: { id: string; title: string; inForce: boolean; status: string; share: number; documentUrl: string | null; drawings?: PlanDrawing[] }[];
  generalPlan: GeneralPlanZone | null;
  heights: { point: Point; value: number }[];
  failures: { source: SourceName; message: string }[];
}

export type SourceName = "neighbours" | "buildings" | "landUse" | "zones" | "buildingLines" | "localPlans" | "generalPlan" | "heights";

export interface GeneralPlanZone {
  zone: string;
  symbol: string;
  since: string;
  share: number;
  infillArea: string | null;
  maxFloorAreaRatio: number | null;
  maxCoverage: number | null;
  maxHeight: number | null;
  minGreen: number | null;
}

export interface Edge {
  segment: Segment;
  side: number;
  /** A unit vector that points out of the plot. */
  normal: Point;
  road: boolean;
  /** No register names the road here; the user showed the way in on this side. */
  byUser?: true;
}

/** One plot of the register in a site. */
export interface SitePlot {
  id: string;
  polygon: Polygon;
  area: number;
  registeredArea: number | null;
  landUse: ParcelCard["landUse"];
  /** Number of the local plan, null without one. */
  plan: string | null;
  /** Empty when it is not known. */
  zone: string;
  /** The symbol comes from the drawing or from a person, because no service gives it. */
  zoneByUser: boolean;
  /** Percent of the plot in that zone, when others take the rest. */
  zoneShare?: number;
  documentUrl: string | null;
  general: GeneralPlanZone | null;
  /** The register calls the plot a road. */
  road: boolean;
}

/** A plot that shares a boundary with the site. */
export interface PlotBeside {
  id: string;
  /** About how many metres of the boundary they share. */
  shared: number;
  road: boolean;
  /** A building of the register stands on both. */
  sharesBuilding: boolean;
}

/**
 * A site: one plot, or several that a person treats as one. `id` is that of the main plot, and `polygon` is the outline of them all.
 * Local coordinates in metres: x to the east, y to the north, measured from `origin` in `crs`. The origin comes from the main plot, so they can be negative.
 */
export interface ParcelCard {
  id: string;
  region: string;
  commune: string;
  crs: SurveyCrs;
  registeredArea: number | null;
  fetchedAt: string;
  fromFixture: boolean;
  origin: Point;
  polygon: Polygon;
  /** The main plot first. */
  plots: SitePlot[];
  /** Boundaries between the plots of the site. No rule measures to them. */
  joins: Segment[];
  around: PlotBeside[];
  measurements: Measurements;
  edges: Edge[];
  neighbours: { id: string; polygon: Polygon }[];
  buildings: { id: string; kind: string; storeys: number | null; polygon: Polygon; onParcel: boolean }[];
  landUse: { code: string; share: number }[];
  zones: { plan: string; symbol: string; description: string; share: number; road: boolean; polygons: Polygon[] }[];
  buildingLines: { plan: string; points: Point[]; read?: boolean }[];
  /** Lines that the model read from the drawing. They stay here when the person leaves them out. */
  readLines?: { lines: { plan: string; points: Point[]; read: boolean }[]; open: Note | null };
  /** A building line stops on the parcel, so the side to build on is not known. */
  openLine: boolean;
  /** Sources without an answer. Rules that need them cannot pass. */
  failed: SourceName[];
  localPlan: { plan: string; zone: string; title: string; documentUrl: string | null; zoneByUser?: boolean; /** Read by the model from the drawing. */ zoneRead?: string; /** Percent of the plot in that zone, when others take the rest. */ zoneShare?: number; /** The register gives the plan's drawing. */ drawing?: boolean } | null;
  drafts: { title: string; status: string }[];
  generalPlan: GeneralPlanZone | null;
  terrain: { min: number; max: number; slope: number } | null;
  gaps: Note[];
}

export interface Note {
  id: string;
  title: string;
  detail: string;
}

export interface ZoningValues {
  /** Percent of the parcel. */
  maxCoverage: number | null;
  maxFloorAreaRatio: number | null;
  /** Percent of the parcel. */
  minGreen: number | null;
  maxHeight: number | null;
  parkingPerDwelling: number | null;
  /** Spaces per 1000 m² of usable floor area. */
  parkingPer1000: number | null;
}

export type ZoningKey = keyof ZoningValues;

export interface ZoningQuote {
  key: ZoningKey;
  value: number | null;
  quote: string;
  page: number | null;
  verified: boolean;
}

export interface Zoning {
  origin: "local-plan" | "general-plan" | "manual";
  quotes: ZoningQuote[];
  conditions: { text: string; quote: string; page: number | null; verified: boolean }[];
  allowedBuildings: string[];
  values: ZoningValues;
  /** The id of the ZoneArea that the limits are of. Older projects do not have it. */
  area?: string;
  /** The building type that the parking rate was read or confirmed for. */
  rateUse?: string;
  confirmed: boolean;
  /** Set when the agent accepted its own reading to go on without asking. The user may still check it in the plan tab. */
  acceptedBy?: "agent";
  /** Why the resolution itself was not read. */
  unread?: string;
  /** Limits of the other zones of a site, by the id of their ZoneArea. They are confirmed together with the main ones. */
  others?: { area: string; zoning: Zoning }[];
  /** The main zone of the site has changed and nobody has read or typed the limits of the new one. */
  toRead?: true;
}

export const ELEMENT_KINDS = [
  "building", "parking", "drive", "path", "terrace", "waste", "bed", "hedge", "tree", "water", "carport", "gazebo", "shed", "furniture",
] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];
export const FURNITURE = ["dining", "lounge", "lounger", "bench", "hammock", "grill", "firepit", "trampoline", "sandbox", "swing", "planter", "compost", "rain-barrel", "other"] as const;
export type Furniture = (typeof FURNITURE)[number];

export interface Plant {
  /** Id of its Species. Gardens saved before the ids have only the name. */
  species?: string;
  name: string;
  count: number;
  /** Width of one grown plant in metres. */
  spread: number;
  /** Height of the grown plant in metres. */
  height: number;
}

export type Wall = "front" | "right" | "back" | "left";

/**
 * A rectangle, unless `outline` or `round` says otherwise. At rotation 0 `width` runs east, `depth` runs north and the front wall faces south.
 * Rotation is in degrees, counter-clockwise.
 */
export interface LayoutElement {
  id: string;
  kind: ElementKind;
  label: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  rotation: number;
  storeys?: number;
  height?: number;
  dwellings?: number;
  /** Walls with windows or doors. */
  openings?: Wall[];
  spaces?: number;
  /** An ellipse inside the rectangle. */
  round?: boolean;
  /** A polygon inside the rectangle, as parts of its width and depth from the centre, so it moves, turns and scales with it. */
  outline?: Point[];
  /** The middle of a path drawn by a person, in the same parts as `outline`, which is made from it. The width is in metres. */
  line?: Line;
  /** Already there and staying, for example a driveway on the photo. */
  existing?: boolean;
  item?: Furniture;
  /** Id of its Piece. Gardens saved before the Pieces have none. */
  piece?: string;
  plants?: Plant[];
}

export interface Layout {
  name: string;
  priority: string;
  rationale: string;
  /** Only in a garden: what code adds to the words of the model. */
  about?: { language: "pl" | "en"; safeFor: ("children" | "pets")[]; notes: string };
  elements: LayoutElement[];
}

export interface Brief {
  buildingType: string;
  minArea: number | null;
  wishes: string;
}

export interface Assumptions {
  /** Access point on the boundary, in local coordinates. */
  access: Point | null;
}
