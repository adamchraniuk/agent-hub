import { existsSync, readFileSync } from "node:fs";

const ASKED = new URL("../test-results/outside.txt", import.meta.url);

/** Fails the run when the server asked for an address outside this computer. */
export default function outside() {
  if (existsSync(ASKED)) throw new Error(`The server asked for public addresses: ${[...new Set(readFileSync(ASKED, "utf8").trim().split("\n"))].join(", ")}`);
}
