import type { ModelUsage } from "../contract";

export const addUsage = (all: ModelUsage[], { model, input, output }: ModelUsage): ModelUsage[] =>
  all.some((u) => u.model === model) ? all.map((u) => (u.model === model ? { model, input: u.input + input, output: u.output + output } : u)) : [...all, { model, input, output }];
