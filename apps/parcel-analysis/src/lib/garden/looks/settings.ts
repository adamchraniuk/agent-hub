import type { Both } from "language";

/** A setting of a Shape: enough to check a value and to show it in a form. Lengths are in metres on a grown plant. */
export type Setting = { name: Both } & (
  | { kind: "number"; min: number; max: number; step: number; usual: number }
  | { kind: "yes-no"; usual: boolean }
  | { kind: "colour"; usual: string }
);
interface Described { name: Both; settings: Record<string, Setting> }

const count = (pl: string, en: string, min: number, max: number, usual: number) => ({ kind: "number", name: { pl, en }, min, max, step: 1, usual }) as const;
const amount = (pl: string, en: string, min: number, max: number, step: number, usual: number) => ({ kind: "number", name: { pl, en }, min, max, step, usual }) as const;
const yesNo = (pl: string, en: string, usual: boolean) => ({ kind: "yes-no", name: { pl, en }, usual }) as const;
const colour = (pl: string, en: string, usual: string) => ({ kind: "colour", name: { pl, en }, usual }) as const;

export const SHAPES = {
  tuft: {
    name: { pl: "Kępa źdźbeł", en: "Tuft of blades" },
    settings: {
      blades: count("Liczba długich źdźbeł", "Number of long blades", 20, 66, 66),
      bladeWidth: amount("Szerokość źdźbła (m)", "Width of a blade (m)", 0.004, 0.06, 0.001, 0.026),
      arch: amount("Przewieszanie (0 sztywne, 1 fontanna)", "Arching (0 stiff, 1 fountain)", 0, 1, 0.05, 0.85),
      plumes: count("Liczba kwiatostanów", "Number of plumes", 0, 15, 15),
      plumeLength: amount("Długość kwiatostanu (m)", "Length of a plume (m)", 0.05, 0.6, 0.01, 0.42),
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
    },
  },
  rosette: {
    name: { pl: "Rozeta szerokich liści", en: "Rosette of broad leaves" },
    settings: {
      leaves: count("Liczba liści", "Number of leaves", 8, 34, 30),
      leafSize: amount("Długość liścia jako część promienia rośliny", "Length of a leaf as a part of the plant's radius", 0.3, 0.9, 0.05, 0.6),
      roundness: amount("Szerokość liścia do jego długości", "Width of a leaf to its length", 0.4, 1.2, 0.05, 1.1),
      stalks: count("Liczba pędów kwiatowych", "Number of flower stalks", 0, 6, 5),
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
} as const satisfies Record<string, Described>;

export type ShapeId = keyof typeof SHAPES;
type Value<S> = S extends { kind: "number" } ? number : S extends { kind: "yes-no" } ? boolean : string;
export type SettingsOf<I extends ShapeId> = { -readonly [K in keyof (typeof SHAPES)[I]["settings"]]: Value<(typeof SHAPES)[I]["settings"][K]> };
export type CheckedLook = { [I in ShapeId]: { shape: I; settings: SettingsOf<I> } }[ShapeId];

export const isColour = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

export function allows(setting: Setting, value: unknown): boolean {
  if (setting.kind === "yes-no") return typeof value === "boolean";
  if (setting.kind === "colour") return isColour(value);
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
