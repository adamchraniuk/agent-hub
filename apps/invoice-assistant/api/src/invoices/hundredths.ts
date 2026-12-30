/** "1234.5" is 123450. Moves the point instead of multiplying, which would not be exact. Null for anything but a plain number. */
export function hundredths(text: string): number | null {
  const [, sign, whole, part = ""] = /^(-?)(\d{1,14})(?:\.(\d{1,8}))?$/.exec(text) ?? [];
  return whole === undefined ? null : Number(`${sign}${whole}${part.slice(0, 2).padEnd(2, "0")}.${part.slice(2) || "0"}`);
}
