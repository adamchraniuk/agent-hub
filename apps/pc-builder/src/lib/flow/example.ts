import { inSpoken } from "language";
import { buildName } from "../buildNames";
import recorded from "./example.json";
import type { Step } from "./trace";

/** A real run, recorded once. */
export const example = {
  date: recorded.date,
  steps: (): Step[] => recorded.steps.map(({ title, detail, variant, ...rest }) => ({ ...rest, title: inSpoken(title), detail: inSpoken(detail), ...(variant && { variant: buildName(variant) }) })),
};
