/** In the order of the numbers: down the left side of the drawing, through the case, and down the right side. */
export const PARTS = ["cpu", "cooler", "ram", "storage", "motherboard", "case", "gpu", "psu"] as const;
export type PartKind = (typeof PARTS)[number];
export const isPartKind = (kind: unknown): kind is PartKind => PARTS.includes(kind as PartKind);

/** A line of a build, in words ready for the screen. */
export interface PcLine {
  kind: string;
  name: string;
  reason: string;
  price: string;
  /** What to draw. Missing in a build that was saved before there was a drawing. */
  part?: string;
  /** In mm: the length of a graphics card, the height of a cooler. For memory the number of modules. Null when it is not known. */
  size?: number | null;
  /** `M.2` or `SATA` of a disk, the format of a board or a power supply, `small` of a case, `boxed` of a processor whose own cooler is used. */
  shape?: string | null;
}
export interface PcCard {
  name: string;
  total: string;
  lines: PcLine[];
}

export interface PcCheck {
  title: string;
  detail: string;
}
export interface TrialBuild {
  total: string;
  lines: PcLine[];
  ok: boolean;
  verdict: string;
  /** What is broken or left to check. */
  checks: PcCheck[];
  /** The kinds of parts that are not as in the person's own build. */
  changed: string[];
  gains: string[];
  losses: string[];
  /** The agent's mark of this build. It goes back to the agent when the person takes the build. */
  seen: string;
}
export interface TrialStep {
  budget: number;
  label: string;
  title: string;
  detail: string;
  /** The place in `builds`, or null when there is no build for this budget. */
  build: number | null;
  /** The person can take it: there is such a build, and it is another one than theirs. */
  offered: boolean;
}
/** One build for every budget of the slider, counted at once. All texts come from the agent. */
export interface Trial {
  name: string;
  /** The agent's mark of the build and the needs that the trial begins from. */
  from: string;
  start: number;
  steps: TrialStep[];
  builds: TrialBuild[];
}
/** What the person takes. The agent counts the build again and compares `from` and `seen`. */
export interface Taken {
  name: string;
  from: string;
  budget: number;
  seen: string;
}

type Drawn = PcLine & { part: PartKind };
/** Null when a build has no facts for a drawing. */
export function drawnOf(lines: PcLine[]): Drawn[] | null {
  return lines.length && lines.every(({ part }) => isPartKind(part)) ? (lines as Drawn[]) : null;
}
/** The own build is counted first and the parts that only another budget adds come after it, so that no number moves with the slider. */
export function numbersOf(own: PcLine[], ...others: PcLine[][]): Map<string, number> {
  const kinds = new Set([own, others.flat()].flatMap((lines) => PARTS.filter((part) => lines.some((line) => line.part === part))));
  return new Map([...kinds].map((part, at) => [part, at + 1]));
}
