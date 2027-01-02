import { say } from "language";

/** A number with its noun. Polish has three forms. */
export function counted(n: number, [one, few, many]: [string, string, string], [single, plural]: [string, string]): string {
  const [ten, hundred] = [n % 10, n % 100];
  const form = n === 1 ? one : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? few : many;
  return say(`${n} ${form}`, `${n} ${n === 1 ? single : plural}`);
}
