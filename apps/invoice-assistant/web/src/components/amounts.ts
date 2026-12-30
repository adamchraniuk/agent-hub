/** What a person may type: 1 234,56 or 1234.56. */
export const MONEY = "\\s*-?\\d[\\d\\s]{0,14}([.,]\\d{1,2})?\\s*";
export const PRICE = "\\s*-?\\d[\\d\\s]{0,14}([.,]\\d{1,8})?\\s*";

/** Moves the point instead of multiplying, which would not be exact. */
export function groszeOf(text: string): number {
  const [whole, part = ""] = text.replace(/\s/g, "").replace(",", ".").split(".") as [string, string?];
  return Number(`${whole}${part.slice(0, 2).padEnd(2, "0")}.${part.slice(2) || "0"}`);
}
export const numberOf = (text: string) => Number(text.replace(/\s/g, "").replace(",", "."));

export const typed = (value: number) => String(value).replace(".", ",");
export const typedMoney = (grosze: number) => (grosze / 100).toFixed(2).replace(".", ",");
export const typedPrice = (grosze: number) => (grosze / 100).toFixed(8).replace(/0{1,6}$/, "").replace(".", ",");
