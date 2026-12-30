/** The same data, also when the database gave the fields back in another order. */
const inOrder = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
export const alike = (a: unknown, b: unknown) => a === b || inOrder(a) === inOrder(b);
