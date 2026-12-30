import type { PieceSet, Traits } from "../piece";

/** Typical things that surprise nobody: no fire where none was asked for, nothing closed, nothing with furniture of its own. */
const PLAIN: Record<PieceSet, string> = {
  swing: "log-two-seats timber-three-seats white-single canopy-sofa porch-bench nest steel-two-belts egg-closed toddler-plastic",
  compost: "three-bays one-bay-slatted two-bays-lid notched-boards thermo-bin cone-green pallets-two-bays wire-ring",
  shed: "gable-plank clapboard-double-door weathered-tin-roof lean-to-wall lean-to-side-window red-brick tool-cupboard metal-green",
  gazebo: "square-white-rails pergola-bare-timber steel-hardtop octagon-white-lantern low-gable-metal bioclimatic-louvres bioclimatic-screens round-colonnade",
  carport: "flat-timber-single flat-timber-double gable-front-single gable-double-tiled slope-timber-metal hip-tiled",
  dining: "slatted-six-folding round-four-armchairs oval-six-armchairs bistro-metal picnic-classic sling-six-glass sling-eight-composite teak-shell-chairs",
  lounge: "wood-corner rattan-corner wood-suite rattan-suite wood-bench-sofa aluminium-two-armchairs wood-facing-sofas rattan-horseshoe rattan-chaise",
  lounger: "wood-wheels wood-mattress sling-aluminium canvas-striped chaise-wood pair-wood-table",
  bench: "teak-upright-slats cast-iron-slatted steel-loop-planks hairpin-slats concrete-legs-back manor-carved-back round-tree-ring",
  hammock: "wood-bow steel-stand timber-posts log-trestles chair-striped",
  grill: "kettle gas-three-burner charcoal-trolley-chimney drum-open brick-chimney brick-with-counter kitchen-stone-gas kitchen-corner",
  firepit: "steel-bowl-legs rusted-bowl-ring fieldstone-ring stone-blocks-grate brick-square steel-collar granite-setts rusted-cube stump-seats",
  trampoline: "round-net round-curved-poles open-round rectangular-net oval-net octagon-net hexagon-kids",
  sandbox: "corner-seats wide-edge simple-boards hexagon octagon-low palisade-round concrete-square",
  planter: "pot-terracotta concrete-bowl concrete-cube corten-trough rattan-trough raised-bed-boards raised-bed-brick corrugated-bed-oval half-barrel",
  "rain-barrel": "oak-open butt-round-green butt-square-brown wall-graphite cube-bare two-drums-pipe",
};

const FULL = `hexagon-lattice square-curtains square-tiled-dining bioclimatic-lounge thatched-round thatched-parasol thatched-bar sliding-canopy-lounge sliding-canopy-timber
  rose-arch-walk pointed-arch-walk timber-walk-vine glass-dome canvas-dome timber-frame-gable grill-pavilion slope-slats-lounge slope-timber-dining glass-orangery round-log-shelter
  iron-birdcage pagoda-tea-house day-bed-cube grill-hut-closed tipi-canvas stone-pillars-tiled mediterranean-pillars living-willow`;

const FLOORS: Record<number, string> = {
  0.16: "hexagon-lattice octagon-white-lantern pagoda-red pagoda-tea-house",
  0.14: "glass-dome canvas-dome",
  0.1: "glass-orangery",
  0.08: "square-curtains square-tiled-dining square-white-rails",
  0.05: "pergola-wisteria-deck shade-sail-square shade-sails-two thatched-round thatched-bar sliding-canopy-timber slope-slats-lounge slope-timber-dining round-colonnade",
  0.03: "bioclimatic-lounge tipi-canvas",
};

/** Heaters stand on terraces beside the wall, so the distance for an open fire is not theirs. */
const HEATERS = ["firepit-heater-pyramid", "firepit-heater-mushroom"];
const FIRES_ELSEWHERE = ["lounge-concrete-fire-pit", "lounge-fire-table-horseshoe", "lounge-fire-table-facing", "lounge-adirondack-fire-circle"];

const ids = (set: PieceSet, names: string) => names.trim().split(/\s+/).map((name) => `${set}-${name}`);
const plain = new Set(Object.entries(PLAIN).flatMap(([set, names]) => ids(set as PieceSet, names)));
const full = new Set(ids("gazebo", FULL));
const floors = new Map(Object.entries(FLOORS).flatMap(([height, names]) => ids("gazebo", names).map((id) => [id, Number(height)] as const)));

export const NAMED_IN_TRAITS = [...plain, ...full, ...floors.keys(), ...HEATERS, ...FIRES_ELSEWHERE];

export function traitsOf(set: PieceSet, id: string): Traits {
  const floor = floors.get(id);
  return {
    ...(plain.has(id) && { plain: true }), ...(full.has(id) && { full: true }), ...(floor && { floor }),
    ...((set === "firepit" ? !HEATERS.includes(id) : FIRES_ELSEWHERE.includes(id)) && { fire: true }),
  };
}
