import { type ModelCall, ModelUnavailable, resolveCall } from "agent-models";
import { places } from "./places.ts";

export function openModel(spec: string | undefined): ModelCall | null {
  if (!spec) return null;
  try {
    const call = resolveCall(spec, { env: process.env });
    return (request) => places.run(() => call(request), { signal: request.signal });
  } catch (error) {
    if (!(error instanceof ModelUnavailable)) throw error;
    console.warn(`Model: ${error.message}`);
    return null;
  }
}
