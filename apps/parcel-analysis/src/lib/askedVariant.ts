/** The variant that the address names. The first one when there is no such variant. */
export function askedVariant(search: string, count: number): number {
  const query = new URLSearchParams(search);
  const asked = query.get("variant") ?? "";
  return /^\d+$/.test(asked) && Number(asked) < count ? Number(asked) : 0;
}
