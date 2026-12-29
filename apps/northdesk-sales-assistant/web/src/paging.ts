import type { Page } from "../../shared/types.ts";

export async function showMore<Item>(list: Page<Item>, load: (after: string) => Promise<Page<Item>>): Promise<void> {
  const after = list.next;
  if (after === undefined) return;
  const older = await load(after);
  if (list.next !== after) return;
  list.items.push(...older.items);
  list.next = older.next;
}

/** Older pages that are already shown stay, unless so much is new that something between them would be missing. */
export function showFirst<Item extends { id: string }>(list: Page<Item>, first: Page<Item>): void {
  const last = first.items.at(-1)?.id;
  const met = first.next === undefined ? -1 : list.items.findIndex((item) => item.id === last);
  const next = met < 0 ? first.next : list.next;
  list.items = met < 0 ? first.items : [...first.items, ...list.items.slice(met + 1)];
  list.next = next;
}
