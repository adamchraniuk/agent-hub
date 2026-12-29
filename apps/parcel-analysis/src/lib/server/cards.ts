import { createHash } from "node:crypto";
import { spoken } from "language";
import { buildCard } from "../card";
import type { ParcelCard, ParcelSources } from "../types";

const KEPT = 60;
const holder = globalThis as { parcelCards?: Map<string, ParcelCard> };

function frozen<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(frozen);
  return value;
}

/**
 * The card of a plot as its data stands in the file, computed once. Its gaps are texts, so each language has its own card.
 * Everybody gets the same object, so it cannot be changed, and what one person typed is added outside, by `withUser`.
 */
export function cardFrom(data: string, fromFixture: boolean): ParcelCard {
  const cards = (holder.parcelCards ??= new Map());
  const madeOf = [spoken(), fromFixture, createHash("sha256").update(data).digest("base64")];
  const key = madeOf.join(" ");
  const card = cards.get(key) ?? frozen(buildCard(JSON.parse(data) as ParcelSources, fromFixture));
  cards.delete(key);
  cards.set(key, card);
  if (cards.size > KEPT) cards.delete(cards.keys().next().value!);
  return card;
}
