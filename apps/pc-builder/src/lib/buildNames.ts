import { type Both, inSpoken } from "language";

/** The Polish name is the key: saved work and the hub already hold it. The hub sends back the name from its card, which may be in either language. */
const NAMES: Both[] = [
  { pl: "Najwięcej mocy w budżecie", en: "Most power for the budget" },
  { pl: "Cichy i z zapasem", en: "Quiet with room to grow" },
  { pl: "Najtańszy pasujący zestaw", en: "Cheapest build that works" },
];
const find = (name: string) => NAMES.find((n) => n.pl === name || n.en === name);

/** A name taken from the screen says nothing about the language of the person. */
export const withoutBuildNames = (text: string): string =>
  NAMES.flatMap(({ pl, en }) => [pl, en]).reduce((left, name) => left.replace(new RegExp(name, "gi"), " "), text);

export const buildKey = (name: string): string => find(name)?.pl ?? name;
/** The name to show. */
export const buildName = (name: string): string => { const known = find(name); return known ? inSpoken(known) : name; };
