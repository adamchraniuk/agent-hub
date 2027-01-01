/** The variant that the hub names in the address of its frame. The first one when there is no such variant. */
export function askedVariant(search: string, count: number): number {
  const query = new URLSearchParams(search);
  const asked = query.get("variant") ?? "";
  return query.get("embed") === "1" && /^\d+$/.test(asked) && Number(asked) < count ? Number(asked) : 0;
}
