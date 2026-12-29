import { z } from "zod";
import type { Page } from "../../../shared/types.ts";

export const PAGE_SIZE = 50;

export type PageQuery = { limit: number; after?: string };
/** Where an item stands in a list from the newest to the oldest. */
export type Place = { at: string; id: string };

/** `after`: the `next` of the page before. */
export const after = z.string().regex(/^[^~]+~/).optional();

export function placeOf(cursor: string): Place {
  const cut = cursor.indexOf("~");
  return { at: cursor.slice(0, cut), id: cursor.slice(cut + 1) };
}

const order = (a: Place, b: Place) => (a.at === b.at ? (a.id < b.id ? 1 : a.id > b.id ? -1 : 0) : a.at < b.at ? 1 : -1);

/** One page of the items. A caller that reads them from the database needs one more than the limit, to know whether there is a next page. */
export function newestFirst<Item>(items: Item[], place: (item: Item) => Place, { limit, after }: PageQuery): Page<Item> {
  const start = after === undefined ? undefined : placeOf(after);
  const sorted = items
    .map((item) => ({ item, place: place(item) }))
    .filter((entry) => !start || order(start, entry.place) < 0)
    .sort((a, b) => order(a.place, b.place));
  const shown = sorted.slice(0, limit);
  const last = shown.at(-1)?.place;
  return { items: shown.map(({ item }) => item), ...(sorted.length > limit && last && { next: `${last.at}~${last.id}` }) };
}
