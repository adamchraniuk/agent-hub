import { createHash } from "node:crypto";
import { spoken } from "language";
import { fixtureName } from "../demo";
import { buildSiteCard, type SitePart } from "../site";
import type { ParcelCard, ParcelSources, PlanReading } from "../types";

const KEPT = 60;
const holder = globalThis as { parcelCards?: Map<string, ParcelCard> };

function frozen<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(frozen);
  return value;
}

/** Files about a whole site are named by its plots, in any order. */
export const siteName = (ids: string[]) => (ids.length === 1 ? fixtureName(ids[0]!) : `site-${createHash("sha256").update(ids.toSorted().join(" ")).digest("hex").slice(0, 16)}`);

/** What is saved of one plot, as it stands in the files. */
export interface SavedPlot {
  data: string;
  fromFixture: boolean;
  reading: string | null;
}

export const partOf = ({ data, fromFixture, reading }: SavedPlot): SitePart => ({ sources: JSON.parse(data) as ParcelSources, fromFixture, reading: reading ? (JSON.parse(reading) as PlanReading) : null });

export const contentOf = (plots: SavedPlot[]): string =>
  [spoken(), ...plots.flatMap(({ data, fromFixture, reading }) => [fromFixture, ...[data, reading ?? ""].map((text) => createHash("sha256").update(text).digest("base64"))])].join(" ");

/**
 * The card of a site as the data of its plots and the readings of their plans stand in the files, computed once. Its gaps are texts, so each language has its own card.
 * Everybody gets the same object, so it cannot be changed, and what one person typed is added outside, by `withUser`.
 */
export function cardFrom(...plots: SavedPlot[]): ParcelCard {
  const cards = (holder.parcelCards ??= new Map());
  const key = contentOf(plots);
  const card = cards.get(key) ?? frozen(buildSiteCard(plots.map(partOf)));
  cards.delete(key);
  cards.set(key, card);
  if (cards.size > KEPT) cards.delete(cards.keys().next().value!);
  return card;
}
