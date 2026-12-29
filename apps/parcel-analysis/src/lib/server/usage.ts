import { AsyncLocalStorage } from "node:async_hooks";
import { type ModelCall, ModelFailure, type Usage } from "../agent/model";

export type ModelUsage = Usage & { model: string };
const counting = new AsyncLocalStorage<Map<string, ModelUsage>>();

/** Reports what each model used for this work, also when it failed or was stopped. */
export function withUsage<T>(work: () => Promise<T>, report: (used: ModelUsage) => void): Promise<T> {
  const used = new Map<string, ModelUsage>();
  return counting.run(used, work).finally(() => used.forEach(report));
}

export const counted = (model: string, call: ModelCall): ModelCall => async (request) => {
  const add = ({ input, output }: Usage) => {
    const all = counting.getStore();
    const before = all?.get(model);
    all?.set(model, { model, input: (before?.input ?? 0) + input, output: (before?.output ?? 0) + output });
  };
  try {
    const result = await call(request);
    add(result.usage);
    return result;
  } catch (error) {
    if (error instanceof ModelFailure) add(error.usage);
    throw error;
  }
};
